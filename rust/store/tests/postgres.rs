use northstar_domain::{
    scenarios::Catalogue,
    simulation::{Session, SimulationError, Timeline},
};
use northstar_store::{SessionStore, StoreError};
use serde_json::{json, to_value};
use tokio_postgres::{Client, NoTls};

struct TestTimeline {
    next: u32,
    duplicate: bool,
}

impl Timeline for TestTimeline {
    fn now(&mut self) -> String {
        "2026-01-01T00:00:00.000Z".to_owned()
    }

    fn new_id(&mut self) -> String {
        if self.duplicate {
            return "audit-proof-2".to_owned();
        }
        self.next += 1;
        format!("audit-proof-{}", self.next)
    }
}

async fn connect(
    dsn: &str,
) -> (
    Client,
    tokio::task::JoinHandle<Result<(), tokio_postgres::Error>>,
) {
    let (client, connection) = tokio_postgres::connect(dsn, NoTls).await.unwrap();
    (client, tokio::spawn(connection))
}

#[tokio::test]
#[ignore = "requires a disposable PostgreSQL database in NORTHSTAR_TEST_PG"]
async fn activity_reports_only_scripted_sessions_and_uses_a_utc_window() {
    let dsn = std::env::var("NORTHSTAR_TEST_PG").unwrap();
    let (mut client, connection) = connect(&dsn).await;
    let transaction = client.transaction().await.unwrap();
    transaction
        .batch_execute(
            "
        SET LOCAL TIME ZONE 'Europe/Helsinki';
        CREATE TEMP TABLE sessions (snapshot jsonb) ON COMMIT DROP;
    ",
        )
        .await
        .unwrap();
    let empty = to_value(SessionStore::activity(&transaction).await.unwrap()).unwrap();
    assert_eq!(empty["totalSessions"], 0);
    assert_eq!(empty["averageProcessingMs"], json!(null));
    assert_eq!(empty["daily"], json!([]));
    transaction.batch_execute("
        INSERT INTO sessions (snapshot)
        SELECT extra || jsonb_build_object(
            'workflowMode', workflow,
            'createdAt', to_char(date_trunc('day', now() AT TIME ZONE 'UTC') - make_interval(days => age), 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')
        )
        FROM (VALUES
            ('scenario', 0, '{\"status\":\"completed\", \"dispatchApproved\":true, \"latency\":[
                {\"stage\":\"transcript-processing\", \"durationMs\":10, \"exceeded\":false},
                {\"stage\":\"transcript-processing\", \"durationMs\":40, \"exceeded\":true},
                {\"stage\":\"speech\", \"durationMs\":1, \"exceeded\":false}
            ]}'::jsonb),
            ('scenario', 29, '{\"manualMode\":true, \"gaps\":[{\"status\":\"open\"},{\"status\":\"closed\"}]}'::jsonb),
            ('scenario', 30, '{}'::jsonb),
            ('live', 0, '{\"manualMode\":true, \"gaps\":[{\"status\":\"open\"}],
                \"latency\":[{\"stage\":\"transcript-processing\", \"durationMs\":90000, \"exceeded\":true}]}'::jsonb)
        ) AS fixtures(workflow, age, extra);
    ").await.unwrap();
    let activity = to_value(SessionStore::activity(&transaction).await.unwrap()).unwrap();
    assert_eq!(activity["dataMode"], "synthetic");
    assert_eq!(activity["source"], "postgresql");
    assert_eq!(activity["totalSessions"], 3);
    assert_eq!(activity["liveSessions"], 0);
    assert_eq!(activity["completedSessions"], 1);
    assert_eq!(activity["manualSessions"], 1);
    assert_eq!(activity["dispatchApprovedSessions"], 1);
    assert_eq!(activity["openGaps"], 1);
    assert_eq!(activity["latencySamples"], 3);
    assert_eq!(activity["latencyExceededSamples"], 1);
    assert_eq!(activity["averageProcessingMs"], 25.0);
    let daily = activity["daily"].as_array().unwrap();
    assert_eq!(daily.len(), 2);
    assert!(daily[0]["date"].as_str().unwrap() < daily[1]["date"].as_str().unwrap());
    assert_eq!(daily[0]["manual"], 1);
    assert_eq!(daily[1]["completed"], 1);
    transaction.rollback().await.unwrap();
    drop(client);
    connection.await.unwrap().unwrap();
}

#[tokio::test]
#[ignore = "requires a disposable PostgreSQL database in NORTHSTAR_TEST_PG"]
async fn snapshots_revisions_and_audit_chain_commit_together() {
    let dsn =
        std::env::var("NORTHSTAR_TEST_PG").expect("set NORTHSTAR_TEST_PG to a disposable database");
    let (mut client, connection) = connect(&dsn).await;
    let (mut second, second_connection) = connect(&dsn).await;
    SessionStore::initialize(&mut client).await.unwrap();
    SessionStore::ping(&client).await.unwrap();
    let catalogue = Catalogue::load().unwrap();
    let scenario = catalogue.get("fi-chest-pain").unwrap();
    let mut clock = TestTimeline {
        next: 0,
        duplicate: false,
    };
    let initial = Session::new(scenario, &mut clock);
    let id = initial.id().to_owned();
    SessionStore::create(&mut client, &initial).await.unwrap();
    assert_eq!(
        to_value(SessionStore::get(&second, &id).await.unwrap()).unwrap(),
        to_value(&initial).unwrap()
    );

    let mut invalid_clock = TestTimeline {
        next: 0,
        duplicate: true,
    };
    assert!(matches!(
        SessionStore::update(&mut client, &id, |state| {
            state.advance(scenario, &mut invalid_clock)
        })
        .await,
        Err(StoreError::Database(_))
    ));
    assert!(matches!(
        SessionStore::update(&mut client, &id, |state| {
            *state = Session::new(scenario, &mut clock);
            Ok(())
        })
        .await,
        Err(StoreError::ChangedHistory)
    ));
    assert!(matches!(
        SessionStore::update(&mut client, &id, |_| Err(SimulationError::Paused)).await,
        Err(StoreError::Simulation(SimulationError::Paused))
    ));
    assert_eq!(
        SessionStore::revisions(&mut second, &id)
            .await
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        to_value(SessionStore::get(&second, &id).await.unwrap()).unwrap(),
        to_value(&initial).unwrap()
    );

    let mut other_clock = TestTimeline {
        next: 100,
        duplicate: false,
    };
    let (one, two) = tokio::join!(
        SessionStore::update(&mut client, &id, |state| state
            .advance(scenario, &mut clock)),
        SessionStore::update(&mut second, &id, |state| state
            .advance(scenario, &mut other_clock)),
    );
    one.unwrap();
    two.unwrap();
    let latest = SessionStore::get(&second, &id).await.unwrap();
    let revisions = SessionStore::revisions(&mut second, &id).await.unwrap();
    assert_eq!(revisions.len(), 3);
    assert_eq!(to_value(&latest).unwrap()["stepIndex"], 1);
    assert_eq!(
        to_value(revisions.last().unwrap()).unwrap(),
        to_value(&latest).unwrap()
    );
    let integrity = SessionStore::verify_integrity(&mut client, &id)
        .await
        .unwrap();
    assert!(integrity.verified);
    assert_eq!(integrity.event_count, latest.audit_events().len());

    client
        .execute(
            "UPDATE session_events SET event = jsonb_set(event, '{detail}', '\"altered\"')
         WHERE session_id = $1 AND sequence = 0",
            &[&id],
        )
        .await
        .unwrap();
    assert!(
        !SessionStore::verify_integrity(&mut client, &id)
            .await
            .unwrap()
            .verified
    );
    SessionStore::delete(&client, &id).await.unwrap();
    assert!(matches!(
        SessionStore::get(&second, &id).await,
        Err(StoreError::NotFound)
    ));
    drop(client);
    drop(second);
    connection.await.unwrap().unwrap();
    second_connection.await.unwrap().unwrap();
}

#[tokio::test]
#[ignore = "requires a legacy-created synthetic session in a disposable PostgreSQL database"]
async fn updates_legacy_created_session_without_resetting_its_audit_chain() {
    let dsn =
        std::env::var("NORTHSTAR_TEST_PG").expect("set NORTHSTAR_TEST_PG to a disposable database");
    let id = std::env::var("NORTHSTAR_TEST_LEGACY_ID")
        .expect("set NORTHSTAR_TEST_LEGACY_ID to a legacy fixture ID");
    let (mut client, connection) = connect(&dsn).await;
    let initial = SessionStore::get(&client, &id).await.unwrap();
    assert!(
        SessionStore::verify_integrity(&mut client, &id)
            .await
            .unwrap()
            .verified
    );
    let mut clock = TestTimeline {
        next: 900,
        duplicate: false,
    };
    let updated = SessionStore::update(&mut client, &id, |state| {
        state.add_operator_note("Synthetic PostgreSQL interoperability note", &mut clock)
    })
    .await
    .unwrap();
    assert!(updated.preserves_history_of(&initial));
    assert_eq!(
        updated.audit_events().len(),
        initial.audit_events().len() + 1
    );
    assert!(
        SessionStore::verify_integrity(&mut client, &id)
            .await
            .unwrap()
            .verified
    );
    drop(client);
    connection.await.unwrap().unwrap();
}
