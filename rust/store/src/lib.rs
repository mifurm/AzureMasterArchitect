#![forbid(unsafe_code)]

pub mod recordings;

use northstar_domain::{
    audit::{verify_chain, Chain, Event, Integrity, Level, GENESIS_HASH},
    simulation::{Session, SessionSummary, SimulationError},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio_postgres::{Client, GenericClient};

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("Simulation session not found.")]
    NotFound,
    #[error("Session identity and existing audit events cannot be changed.")]
    ChangedHistory,
    #[error("Audit chain event count does not match the session snapshot.")]
    UnmatchedCount,
    #[error("Database schema is not initialized.")]
    NotInitialized,
    #[error("Audit chain exceeds the supported event count.")]
    CountOutOfRange,
    #[error("PostgreSQL session storage failed: {0}")]
    Database(#[from] tokio_postgres::Error),
    #[error("Session JSON is invalid: {0}")]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Recording(#[from] recordings::RecordingError),
    #[error(transparent)]
    Simulation(#[from] SimulationError),
}

pub struct SessionStore;

pub struct SessionHistory {
    pub revisions: Vec<Session>,
    pub recordings: Vec<recordings::Summary>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    generated_at: String,
    data_mode: ActivityMode,
    source: ActivitySource,
    total_sessions: u64,
    live_sessions: u64,
    completed_sessions: u64,
    manual_sessions: u64,
    dispatch_approved_sessions: u64,
    open_gaps: u64,
    latency_samples: u64,
    latency_exceeded_samples: u64,
    average_processing_ms: Option<f64>,
    daily: Vec<DailyActivity>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum ActivityMode {
    Synthetic,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum ActivitySource {
    Postgresql,
}

#[derive(Deserialize, Serialize)]
struct DailyActivity {
    date: String,
    sessions: u64,
    completed: u64,
    manual: u64,
}

impl SessionStore {
    pub async fn initialize(client: &mut Client) -> Result<(), StoreError> {
        let transaction = client.transaction().await?;
        transaction
            .execute("SELECT pg_advisory_xact_lock(1122026)", &[])
            .await?;
        transaction
            .batch_execute(include_str!("schema.sql"))
            .await?;
        transaction.commit().await?;
        Ok(())
    }

    pub async fn ping(client: &Client) -> Result<(), StoreError> {
        if client
            .query_opt("SELECT version FROM session_schema WHERE version = 1", &[])
            .await?
            .is_none()
        {
            return Err(StoreError::NotInitialized);
        }
        Ok(())
    }

    pub async fn create(client: &mut Client, session: &Session) -> Result<(), StoreError> {
        let snapshot = serde_json::to_value(session)?;
        let transaction = client.transaction().await?;
        transaction.execute(
            "INSERT INTO sessions (id, snapshot, updated_at) VALUES ($1, $2, $3::text::timestamptz)",
            &[&session.id(), &snapshot, &session.updated_at()],
        ).await?;
        append_events(&transaction, session, 0).await?;
        append_revision(&transaction, session.id(), &snapshot).await?;
        transaction.commit().await?;
        Ok(())
    }

    pub async fn get(client: &Client, id: &str) -> Result<Session, StoreError> {
        read(client, id, false).await
    }

    pub async fn activity(client: &impl GenericClient) -> Result<Activity, StoreError> {
        let row = client.query_one(include_str!("activity.sql"), &[]).await?;
        Ok(serde_json::from_value(row.get(0))?)
    }

    pub async fn list(
        client: &Client,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<SessionSummary>, StoreError> {
        let rows = client
            .query(
                "SELECT jsonb_strip_nulls(jsonb_build_object(
                    'id', id,
                    'scenarioId', snapshot->>'scenarioId',
                    'createdAt', snapshot->>'createdAt',
                    'updatedAt', snapshot->>'updatedAt',
                    'status', snapshot->>'status',
                    'transcriptLines', jsonb_array_length(snapshot->'transcript'),
                    'recordStatus', snapshot->'record'->>'status',
                    'classification', NULLIF(snapshot->'record'->>'classification', 'Not confirmed'),
                    'location', NULLIF(snapshot->'record'->>'location', 'Not confirmed'),
                    'dispatch', CASE WHEN snapshot->>'dispatchApproved' = 'true' THEN 'approved'
                                     WHEN snapshot->>'dispatchRejected' = 'true' THEN 'rejected' END
                 )) FROM sessions WHERE snapshot->>'workflowMode' = 'scenario'
             ORDER BY updated_at DESC, id LIMIT $1 OFFSET $2",
                &[&limit, &offset],
            )
            .await?;
        rows.iter()
            .map(|row| Ok(serde_json::from_value(row.get(0))?))
            .collect()
    }

    pub async fn update(
        client: &mut Client,
        id: &str,
        change: impl FnOnce(&mut Session) -> Result<(), SimulationError>,
    ) -> Result<Session, StoreError> {
        let transaction = client.transaction().await?;
        let previous = read(&transaction, id, true).await?;
        let mut next = previous.clone();
        change(&mut next)?;
        Self::write_revision(&transaction, &previous, &next).await?;
        transaction.commit().await?;
        Ok(next)
    }

    pub async fn revisions(client: &mut Client, id: &str) -> Result<Vec<Session>, StoreError> {
        let transaction = client.transaction().await?;
        read(&transaction, id, true).await?;
        let revisions = read_revisions(&transaction, id).await?;
        transaction.commit().await?;
        Ok(revisions)
    }

    pub async fn history(client: &mut Client, id: &str) -> Result<SessionHistory, StoreError> {
        let transaction = client.transaction().await?;
        read(&transaction, id, true).await?;
        let revisions = read_revisions(&transaction, id).await?;
        let recordings = recordings::list(&transaction, id).await?;
        transaction.commit().await?;
        Ok(SessionHistory {
            revisions,
            recordings,
        })
    }

    async fn write_revision(
        transaction: &tokio_postgres::Transaction<'_>,
        previous: &Session,
        next: &Session,
    ) -> Result<(), StoreError> {
        if !next.preserves_history_of(previous) {
            return Err(StoreError::ChangedHistory);
        }
        let id = next.id();
        let snapshot = serde_json::to_value(next)?;
        append_events(transaction, next, previous.audit_events().len()).await?;
        transaction.execute(
            "UPDATE sessions SET snapshot = $2, updated_at = $3::text::timestamptz WHERE id = $1",
            &[&id, &snapshot, &next.updated_at()],
        ).await?;
        append_revision(transaction, id, &snapshot).await?;
        Ok(())
    }

    pub async fn verify_integrity(client: &mut Client, id: &str) -> Result<Integrity, StoreError> {
        let transaction = client.transaction().await?;
        read(&transaction, id, true).await?;
        let rows = transaction
            .query(
                "SELECT event FROM session_events WHERE session_id = $1 ORDER BY sequence",
                &[&id],
            )
            .await?;
        let events: Vec<StoredEvent> = rows
            .iter()
            .map(|row| serde_json::from_value(row.get(0)))
            .collect::<Result<_, _>>()?;
        let borrowed: Vec<_> = events.iter().map(StoredEvent::borrow).collect();
        let chain = get_chain(&transaction, id).await?;
        let result = verify_chain(&borrowed, &chain.head, chain.length)?;
        transaction.commit().await?;
        Ok(result)
    }

    pub async fn delete(client: &Client, id: &str) -> Result<(), StoreError> {
        if client
            .execute(
                "DELETE FROM sessions WHERE id = $1 AND snapshot->>'workflowMode' = 'scenario'",
                &[&id],
            )
            .await?
            == 0
        {
            return Err(StoreError::NotFound);
        }
        Ok(())
    }
}

async fn read(client: &impl GenericClient, id: &str, lock: bool) -> Result<Session, StoreError> {
    let query = if lock {
        "SELECT snapshot FROM sessions WHERE id = $1 AND snapshot->>'workflowMode' = 'scenario' FOR UPDATE"
    } else {
        "SELECT snapshot FROM sessions WHERE id = $1 AND snapshot->>'workflowMode' = 'scenario'"
    };
    let row = client
        .query_opt(query, &[&id])
        .await?
        .ok_or(StoreError::NotFound)?;
    Ok(serde_json::from_value(row.get(0))?)
}

async fn read_revisions(client: &impl GenericClient, id: &str) -> Result<Vec<Session>, StoreError> {
    client
        .query(
            "SELECT snapshot FROM session_revisions WHERE session_id = $1 ORDER BY revision",
            &[&id],
        )
        .await?
        .iter()
        .map(|row| Ok(serde_json::from_value(row.get(0))?))
        .collect()
}

async fn get_chain(client: &impl GenericClient, id: &str) -> Result<Chain, StoreError> {
    if let Some(row) = client
        .query_opt(
            "SELECT head, event_count FROM session_audit_chain WHERE session_id = $1",
            &[&id],
        )
        .await?
    {
        let count: i32 = row.get(1);
        return Ok(Chain {
            head: row.get(0),
            length: count.try_into().map_err(|_| StoreError::CountOutOfRange)?,
        });
    }
    Ok(Chain {
        head: GENESIS_HASH.to_owned(),
        length: 0,
    })
}

async fn append_events(
    client: &impl GenericClient,
    session: &Session,
    from: usize,
) -> Result<(), StoreError> {
    let new_events: Vec<_> = session.audit_events().skip(from).collect();
    let chain = get_chain(client, session.id()).await?;
    if chain.length != from {
        return Err(StoreError::UnmatchedCount);
    }
    if new_events.is_empty() {
        return Ok(());
    }
    let chain = chain.extend(&new_events)?;
    let count: i32 = chain
        .length
        .try_into()
        .map_err(|_| StoreError::CountOutOfRange)?;
    for (index, event) in (from..).zip(new_events) {
        let sequence: i32 = index.try_into().map_err(|_| StoreError::CountOutOfRange)?;
        let no_evidence = event.evidence.is_none();
        let mut event = serde_json::to_value(event)?;
        // The digest canonicalises missing evidence as null, but stored legacy events omit it.
        if no_evidence {
            if let Some(fields) = event.as_object_mut() {
                fields.remove("evidence");
            }
        }
        client
            .execute(
                "INSERT INTO session_events (session_id, sequence, event) VALUES ($1, $2, $3)",
                &[&session.id(), &sequence, &event],
            )
            .await?;
    }
    client.execute(
        "INSERT INTO session_audit_chain (session_id, head, event_count) VALUES ($1, $2, $3)
         ON CONFLICT (session_id) DO UPDATE SET head = EXCLUDED.head, event_count = EXCLUDED.event_count",
        &[&session.id(), &chain.head, &count],
    ).await?;
    Ok(())
}

async fn append_revision(
    client: &impl GenericClient,
    id: &str,
    snapshot: &Value,
) -> Result<(), StoreError> {
    client
        .execute(
            "INSERT INTO session_revisions (session_id, revision, snapshot)
         SELECT $1, COALESCE(MAX(revision), -1) + 1, $2
         FROM session_revisions WHERE session_id = $1",
            &[&id, snapshot],
        )
        .await?;
    Ok(())
}

#[derive(Deserialize)]
struct StoredEvent {
    id: String,
    timestamp: String,
    actor: String,
    action: String,
    detail: String,
    level: Level,
    evidence: Option<String>,
}

impl StoredEvent {
    fn borrow(&self) -> Event<'_> {
        Event {
            id: &self.id,
            timestamp: &self.timestamp,
            actor: &self.actor,
            action: &self.action,
            detail: &self.detail,
            level: self.level,
            evidence: self.evidence.as_deref(),
        }
    }
}
