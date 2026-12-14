use std::{cmp::Ordering, collections::HashSet};

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Assertion {
    Present,
    Absent,
    Uncertain,
}

pub struct FactEvidence<'a> {
    pub key: &'a str,
    pub assertion: Option<Assertion>,
    pub confirmed: bool,
}

pub fn live_required_capabilities(facts: &[FactEvidence<'_>]) -> Vec<&'static str> {
    let may_be_present = |keys: &[&str]| {
        facts.iter().any(|fact| {
            keys.contains(&fact.key)
                && !(fact.assertion == Some(Assertion::Absent) && fact.confirmed)
        })
    };
    let mut required = Vec::new();
    if may_be_present(&["symptoms"]) {
        required.extend(["ALS", "cardiac monitoring"]);
    } else if may_be_present(&["condition", "breathing", "bleeding", "collapse"]) {
        required.push("ALS");
    }
    if may_be_present(&["hazards"]) {
        required.push("firefighting");
    }
    required
}

pub struct ResponseUnit<'a> {
    pub id: &'a str,
    pub eta_minutes: f64,
    pub distance_km: f64,
    pub capabilities: &'a [&'a str],
    pub available: bool,
}

pub struct RankedUnit<'unit, 'data> {
    pub source_index: usize,
    pub unit: &'unit ResponseUnit<'data>,
    pub rank: Option<usize>,
    pub exclusion_reason: Option<String>,
}

impl RankedUnit<'_, '_> {
    pub fn eligible(&self) -> bool {
        self.exclusion_reason.is_none()
    }

    pub fn recommended(&self) -> bool {
        self.rank == Some(1)
    }
}

fn normalize(value: &str) -> String {
    value.trim_matches(js_whitespace).to_lowercase()
}

pub(crate) fn js_whitespace(c: char) -> bool {
    // ECMAScript whitespace differs from Rust's Unicode whitespace at U+0085 and U+FEFF.
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

fn sort_metric(a: f64, b: f64) -> Ordering {
    match (a.is_finite(), b.is_finite()) {
        (true, true) if a < b => Ordering::Less,
        (true, true) if a > b => Ordering::Greater,
        (true, false) => Ordering::Less,
        (false, true) => Ordering::Greater,
        _ => Ordering::Equal,
    }
}

pub fn rank_response_units<'unit, 'data>(
    units: &'unit [ResponseUnit<'data>],
    required_capabilities: &[&str],
) -> Vec<RankedUnit<'unit, 'data>> {
    let required = required_capabilities
        .iter()
        .map(|&capability| (capability, normalize(capability)))
        .collect::<Vec<_>>();
    let mut ranked = units
        .iter()
        .enumerate()
        .map(|(source_index, unit)| {
            let capabilities = unit
                .capabilities
                .iter()
                .map(|value| normalize(value))
                .collect::<HashSet<_>>();
            let missing = required
                .iter()
                .filter_map(|(original, key)| (!capabilities.contains(key)).then_some(*original))
                .collect::<Vec<_>>();
            let mut exclusions = Vec::new();
            if !unit.available {
                exclusions.push("Unit is not available".to_owned());
            }
            if !missing.is_empty() {
                exclusions.push(format!(
                    "Missing required capabilities: {}",
                    missing.join(", ")
                ));
            }
            if !unit.eta_minutes.is_finite()
                || unit.eta_minutes < 0.0
                || !unit.distance_km.is_finite()
                || unit.distance_km < 0.0
            {
                exclusions.push("Invalid ETA or distance".to_owned());
            }
            RankedUnit {
                source_index,
                unit,
                rank: None,
                exclusion_reason: (!exclusions.is_empty()).then(|| exclusions.join("; ")),
            }
        })
        .collect::<Vec<_>>();
    ranked.sort_by(|a, b| {
        b.eligible()
            .cmp(&a.eligible())
            .then_with(|| sort_metric(a.unit.eta_minutes, b.unit.eta_minutes))
            .then_with(|| sort_metric(a.unit.distance_km, b.unit.distance_km))
            .then_with(|| a.unit.id.encode_utf16().cmp(b.unit.id.encode_utf16()))
    });
    for (index, item) in ranked
        .iter_mut()
        .take_while(|item| item.eligible())
        .enumerate()
    {
        item.rank = Some(index + 1);
    }
    ranked
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum SessionStatus {
    Ready,
    Active,
    AwaitingApproval,
    Completed,
    Escalated,
    Manual,
}

pub struct ResponseDecision<'a> {
    pub shadow: bool,
    pub manual: bool,
    pub already_decided: bool,
    pub status: SessionStatus,
    pub live_call_open: bool,
    pub open_gaps: Option<usize>,
    pub verified_locations: usize,
    pub required_capabilities: &'a [&'a str],
    pub units: &'a [ResponseUnit<'a>],
}

impl ResponseDecision<'_> {
    /// Indicates whether the simulation can present a decision. It does not authorise an approval.
    pub fn can_decide(&self) -> bool {
        if self.shadow || self.manual || self.already_decided {
            return false;
        }
        if self.status == SessionStatus::AwaitingApproval {
            return true;
        }
        self.live_call_open
            && self.status == SessionStatus::Active
            && !self.required_capabilities.is_empty()
            && self.open_gaps == Some(0)
            && self.verified_locations == 1
            && rank_response_units(self.units, self.required_capabilities)
                .iter()
                .any(RankedUnit::eligible)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unit<'a>(
        id: &'a str,
        eta_minutes: f64,
        distance_km: f64,
        capabilities: &'a [&'a str],
    ) -> ResponseUnit<'a> {
        ResponseUnit {
            id,
            eta_minutes,
            distance_km,
            capabilities,
            available: true,
        }
    }

    #[test]
    fn recomputes_availability_capabilities_and_rank_instead_of_trusting_recommendations() {
        let units = [
            unit("C", 4.0, 3.0, &["ALS"]),
            unit("B", 4.0, 1.0, &[" ALS "]),
            unit("A", 4.0, 1.0, &["als"]),
            ResponseUnit {
                available: false,
                ..unit("FAST", 1.0, 0.0, &["ALS"])
            },
            unit("BLS", 0.0, 0.0, &["BLS"]),
            unit("UNKNOWN", f64::NAN, 1.0, &["ALS"]),
        ];
        let ranked = rank_response_units(&units, &["ALS"]);
        let ordered = ranked
            .iter()
            .map(|item| (item.unit.id, item.rank))
            .collect::<Vec<_>>();
        assert_eq!(
            ordered,
            [
                ("A", Some(1)),
                ("B", Some(2)),
                ("C", Some(3)),
                ("BLS", None),
                ("FAST", None),
                ("UNKNOWN", None)
            ]
        );
        assert_eq!(ranked.iter().filter(|item| item.recommended()).count(), 1);
        assert_eq!(
            ranked[3].exclusion_reason.as_deref(),
            Some("Missing required capabilities: ALS")
        );
        assert_eq!(
            ranked[4].exclusion_reason.as_deref(),
            Some("Unit is not available")
        );
        assert_eq!(
            ranked[5].exclusion_reason.as_deref(),
            Some("Invalid ETA or distance")
        );
    }

    #[test]
    fn unconfirmed_absence_cannot_remove_a_capability_requirement() {
        let mut facts = [
            FactEvidence {
                key: "symptoms",
                assertion: None,
                confirmed: false,
            },
            FactEvidence {
                key: "collapse",
                assertion: Some(Assertion::Present),
                confirmed: true,
            },
            FactEvidence {
                key: "hazards",
                assertion: Some(Assertion::Absent),
                confirmed: false,
            },
        ];
        assert_eq!(
            live_required_capabilities(&facts),
            ["ALS", "cardiac monitoring", "firefighting"]
        );
        facts[2].confirmed = true;
        assert_eq!(
            live_required_capabilities(&facts),
            ["ALS", "cardiac monitoring"]
        );
    }

    #[test]
    fn live_simulation_fails_closed_on_missing_evidence_and_unavailable_units() {
        let units = [unit("A", 4.0, 1.0, &["ALS"])];
        let unavailable = [ResponseUnit {
            available: false,
            ..unit("A", 4.0, 1.0, &["ALS"])
        }];
        let mut decision = ResponseDecision {
            shadow: false,
            manual: false,
            already_decided: false,
            status: SessionStatus::Active,
            live_call_open: true,
            open_gaps: Some(0),
            verified_locations: 1,
            required_capabilities: &["ALS"],
            units: &units,
        };
        assert!(decision.can_decide());
        decision.shadow = true;
        assert!(!decision.can_decide());
        decision.shadow = false;
        decision.open_gaps = None;
        assert!(!decision.can_decide());
        decision.open_gaps = Some(0);
        decision.verified_locations = 2;
        assert!(!decision.can_decide());
        decision.verified_locations = 1;
        decision.units = &unavailable;
        assert!(!decision.can_decide());
    }
}
