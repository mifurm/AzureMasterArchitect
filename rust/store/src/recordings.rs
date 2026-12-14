use crate::{read, SessionStore, StoreError};
use northstar_domain::simulation::{Session, Timeline};
use serde::{Deserialize, Serialize};
use tokio_postgres::{Client, Transaction};

pub const CHUNK_LIMIT: usize = 1024 * 1024;
const RECORDING_LIMIT: usize = 20 * CHUNK_LIMIT;
const MAX_CHUNKS: i32 = 1000;

#[derive(Debug, thiserror::Error)]
pub enum RecordingError {
    #[error("Recording not found.")]
    NotFound,
    #[error("Unsupported recording content type.")]
    ContentType,
    #[error("Recording chunks must contain 1 byte to 1 MiB.")]
    ChunkSize,
    #[error("Recording sequence must be an integer from 0 to 999.")]
    Sequence,
    #[error("Recording retry has different content.")]
    RetryConflict,
    #[error("Recording is completed.")]
    Completed,
    #[error("Recording chunks must be sequential, starting at zero.")]
    Gap,
    #[error("Recording exceeds the 20 MiB limit.")]
    Size,
    #[error("Recording metadata does not match stored chunks.")]
    Metadata,
}

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum Status {
    Active,
    Completed,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    id: String,
    session_id: String,
    content_type: String,
    created_at: String,
    status: Status,
    byte_length: usize,
    chunks: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    completed_at: Option<String>,
}

impl Summary {
    pub fn content_type(&self) -> &str {
        &self.content_type
    }

    fn validate(&self, id: &str) -> Result<(), StoreError> {
        if self.session_id != id
            || self.byte_length > RECORDING_LIMIT
            || !(0..=MAX_CHUNKS).contains(&self.chunks)
            || (self.status == Status::Completed) != self.completed_at.is_some()
            || !is_audio(&self.content_type)
        {
            return Err(RecordingError::Metadata.into());
        }
        Ok(())
    }
}

fn is_audio(value: &str) -> bool {
    if matches!(
        value,
        "audio/wav" | "audio/wave" | "audio/x-wav" | "audio/ogg" | "audio/webm"
    ) {
        return true;
    }
    value.split_once(';').is_some_and(|(mime, parameter)| {
        matches!(mime, "audio/ogg" | "audio/webm")
            && matches!(
                parameter.trim_start_matches([' ', '\t']),
                "codecs=opus" | "codecs=\"opus\""
            )
    })
}

pub struct RecordingStore;

impl RecordingStore {
    pub async fn list(client: &mut Client, id: &str) -> Result<Vec<Summary>, StoreError> {
        let transaction = client.transaction().await?;
        read(&transaction, id, true).await?;
        let summaries = list(&transaction, id).await?;
        transaction.commit().await?;
        Ok(summaries)
    }

    pub async fn create(
        client: &mut Client,
        id: &str,
        content_type: &str,
        timeline: &mut impl Timeline,
    ) -> Result<Summary, StoreError> {
        let content_type = content_type.trim().to_ascii_lowercase();
        if !is_audio(&content_type) {
            return Err(RecordingError::ContentType.into());
        }
        let transaction = client.transaction().await?;
        let previous = read(&transaction, id, true).await?;
        let summary = Summary {
            id: timeline.new_id(),
            session_id: id.to_owned(),
            content_type,
            created_at: timeline.now(),
            status: Status::Active,
            byte_length: 0,
            chunks: 0,
            completed_at: None,
        };
        transaction
            .execute(
                "INSERT INTO session_recordings (session_id, id, summary) VALUES ($1, $2, $3)",
                &[&id, &summary.id, &serde_json::to_value(&summary)?],
            )
            .await?;
        audit(&transaction, &previous, &summary, timeline).await?;
        transaction.commit().await?;
        Ok(summary)
    }

    pub async fn append(
        client: &mut Client,
        id: &str,
        recording: &str,
        sequence: i32,
        data: &[u8],
    ) -> Result<Summary, StoreError> {
        if !(0..MAX_CHUNKS).contains(&sequence) {
            return Err(RecordingError::Sequence.into());
        }
        if data.is_empty() || data.len() > CHUNK_LIMIT {
            return Err(RecordingError::ChunkSize.into());
        }
        let transaction = client.transaction().await?;
        read(&transaction, id, true).await?;
        let mut summary = get(&transaction, id, recording).await?;
        if sequence < summary.chunks {
            let identical = transaction
                .query_opt(
                    "SELECT data = $4 FROM session_recording_chunks WHERE session_id = $1
                 AND recording_id = $2 AND sequence = $3",
                    &[&id, &recording, &sequence, &data],
                )
                .await?
                .is_some_and(|row| row.get(0));
            if !identical {
                return Err(RecordingError::RetryConflict.into());
            }
        } else {
            if summary.status == Status::Completed {
                return Err(RecordingError::Completed.into());
            }
            if sequence != summary.chunks {
                return Err(RecordingError::Gap.into());
            }
            if summary.byte_length + data.len() > RECORDING_LIMIT {
                return Err(RecordingError::Size.into());
            }
            transaction.execute(
                "INSERT INTO session_recording_chunks (session_id, recording_id, sequence, data) VALUES ($1, $2, $3, $4)",
                &[&id, &recording, &sequence, &data],
            ).await?;
            summary.byte_length += data.len();
            summary.chunks += 1;
            save(&transaction, &summary).await?;
        }
        transaction.commit().await?;
        Ok(summary)
    }

    pub async fn complete(
        client: &mut Client,
        id: &str,
        recording: &str,
        timeline: &mut impl Timeline,
    ) -> Result<Summary, StoreError> {
        let transaction = client.transaction().await?;
        let previous = read(&transaction, id, true).await?;
        let mut summary = get(&transaction, id, recording).await?;
        if summary.status == Status::Active {
            summary.status = Status::Completed;
            summary.completed_at = Some(timeline.now());
            save(&transaction, &summary).await?;
            audit(&transaction, &previous, &summary, timeline).await?;
        }
        transaction.commit().await?;
        Ok(summary)
    }

    pub async fn audio(
        client: &mut Client,
        id: &str,
        recording: &str,
    ) -> Result<(Summary, Vec<u8>), StoreError> {
        let transaction = client.transaction().await?;
        read(&transaction, id, true).await?;
        let summary = get(&transaction, id, recording).await?;
        let row = transaction
            .query_one(
                "SELECT count(*), coalesce(sum(octet_length(data)), 0), coalesce(max(sequence), -1)
             FROM session_recording_chunks WHERE session_id = $1 AND recording_id = $2",
                &[&id, &recording],
            )
            .await?;
        if row.get::<_, i64>(0) != i64::from(summary.chunks)
            || row.get::<_, i64>(1) != summary.byte_length as i64
            || row.get::<_, i32>(2) != summary.chunks - 1
        {
            return Err(RecordingError::Metadata.into());
        }
        let mut audio = Vec::with_capacity(summary.byte_length);
        for row in transaction.query(
            "SELECT data FROM session_recording_chunks WHERE session_id = $1 AND recording_id = $2 ORDER BY sequence",
            &[&id, &recording],
        ).await? {
            audio.extend_from_slice(row.get(0));
        }
        transaction.commit().await?;
        Ok((summary, audio))
    }
}

pub(crate) async fn list(
    transaction: &Transaction<'_>,
    id: &str,
) -> Result<Vec<Summary>, StoreError> {
    transaction.query(
        "SELECT id, summary FROM session_recordings WHERE session_id = $1 ORDER BY summary->>'createdAt', id",
        &[&id],
    ).await?.into_iter().map(|row| decode(row.get(1), id, row.get(0))).collect()
}

fn decode(value: serde_json::Value, id: &str, recording: &str) -> Result<Summary, StoreError> {
    let summary: Summary = serde_json::from_value(value)?;
    summary.validate(id)?;
    if recording != summary.id {
        return Err(RecordingError::Metadata.into());
    }
    Ok(summary)
}

async fn get(
    transaction: &Transaction<'_>,
    id: &str,
    recording: &str,
) -> Result<Summary, StoreError> {
    let row = transaction
        .query_opt(
            "SELECT summary FROM session_recordings WHERE session_id = $1 AND id = $2",
            &[&id, &recording],
        )
        .await?
        .ok_or(RecordingError::NotFound)?;
    decode(row.get(0), id, recording)
}

async fn save(transaction: &Transaction<'_>, summary: &Summary) -> Result<(), StoreError> {
    transaction
        .execute(
            "UPDATE session_recordings SET summary = $3 WHERE session_id = $1 AND id = $2",
            &[
                &summary.session_id,
                &summary.id,
                &serde_json::to_value(summary)?,
            ],
        )
        .await?;
    Ok(())
}

async fn audit(
    transaction: &Transaction<'_>,
    previous: &Session,
    summary: &Summary,
    timeline: &mut impl Timeline,
) -> Result<(), StoreError> {
    let mut next = previous.clone();
    next.record_audio_event(
        summary.status == Status::Completed,
        format!(
            "Synthetic recording {}: {}, {} bytes, {} chunks.",
            summary.id, summary.content_type, summary.byte_length, summary.chunks
        ),
        &serde_json::to_string(summary)?,
        timeline,
    );
    SessionStore::write_revision(transaction, previous, &next).await
}
