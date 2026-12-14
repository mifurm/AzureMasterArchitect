use serde::Serialize;
use sha2::{Digest, Sha256};

pub const GENESIS_HASH: &str = "0000000000000000000000000000000000000000000000000000000000000000";

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Info,
    Success,
    Warning,
    Blocked,
}

#[derive(Clone, Serialize)]
pub struct Event<'a> {
    // Field order and explicit null evidence are part of the persisted TypeScript hash format.
    pub id: &'a str,
    pub timestamp: &'a str,
    pub actor: &'a str,
    pub action: &'a str,
    pub detail: &'a str,
    pub level: Level,
    pub evidence: Option<&'a str>,
}

pub fn hash_link(previous: &str, event: &Event<'_>) -> serde_json::Result<String> {
    let mut hash = Sha256::new();
    hash.update(previous.as_bytes());
    hash.update(b":");
    hash.update(serde_json::to_vec(event)?);
    Ok(hex::encode(hash.finalize()))
}

#[derive(Debug, PartialEq, Eq)]
pub struct Chain {
    pub head: String,
    pub length: usize,
}

impl Chain {
    pub fn from_events(events: &[Event<'_>]) -> serde_json::Result<Self> {
        Self {
            head: GENESIS_HASH.to_owned(),
            length: 0,
        }
        .extend(events)
    }

    pub fn extend(mut self, new_events: &[Event<'_>]) -> serde_json::Result<Self> {
        for event in new_events {
            self.head = hash_link(&self.head, event)?;
        }
        self.length = self.length.checked_add(new_events.len()).ok_or_else(|| {
            serde_json::Error::io(std::io::Error::other("audit chain length overflow"))
        })?;
        Ok(self)
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Integrity {
    pub verified: bool,
    pub event_count: usize,
    pub expected_head: String,
    pub stored_head: String,
}

pub fn verify_chain(
    events: &[Event<'_>],
    stored_head: &str,
    stored_count: usize,
) -> serde_json::Result<Integrity> {
    let recomputed = Chain::from_events(events)?;
    Ok(Integrity {
        verified: recomputed.head == stored_head && recomputed.length == stored_count,
        event_count: events.len(),
        expected_head: recomputed.head,
        stored_head: stored_head.to_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn events() -> [Event<'static>; 2] {
        let first = Event {
            id: "evt-1",
            timestamp: "2026-01-01T00:00:00.000Z",
            actor: "System",
            action: "Session created",
            detail: "Sámi 🧭\n\t\u{1}\\\"",
            level: Level::Info,
            evidence: None,
        };
        let second = Event {
            id: "evt-2",
            actor: "Operator",
            action: "Checked",
            detail: "synthetic only",
            evidence: Some("POL-DISPATCH-001"),
            ..first
        };
        [first, second]
    }

    #[test]
    fn agrees_with_existing_hashes_for_null_evidence_unicode_and_escapes() {
        let events = events();
        let first = Chain::from_events(&events[..1]).unwrap();
        assert_eq!(
            first.head,
            "a7ea496b93400be01fa0d6883ea8aebda9f175248b9229340c5c04490e07ee1b"
        );
        let all = Chain::from_events(&events).unwrap();
        assert_eq!(
            all.head,
            "6a04030578508187059ebe9c26975baa6d61551ec3b2c8337297ec604140f33f"
        );
        assert_eq!(first.extend(&events[1..]).unwrap(), all);
        assert!(
            verify_chain(&events, &all.head, all.length)
                .unwrap()
                .verified
        );
    }

    #[test]
    fn rejects_edit_reorder_deletion_and_wrong_count() {
        let mut events = events();
        let all = Chain::from_events(&events).unwrap();
        assert!(!verify_chain(&events, &all.head, 1).unwrap().verified);
        assert!(
            !verify_chain(&events[..1], &all.head, all.length)
                .unwrap()
                .verified
        );
        events.swap(0, 1);
        assert!(
            !verify_chain(&events, &all.head, all.length)
                .unwrap()
                .verified
        );
        events.swap(0, 1);
        events[0].detail = "edited";
        assert!(
            !verify_chain(&events, &all.head, all.length)
                .unwrap()
                .verified
        );
    }
}
