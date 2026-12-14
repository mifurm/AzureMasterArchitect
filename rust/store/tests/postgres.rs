use northstar_domain::{
    scenarios::Catalogue,
    simulation::{Session, SimulationError, Timeline},
};
use northstar_store::{SessionStore, StoreError};
use serde_json::to_value;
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
