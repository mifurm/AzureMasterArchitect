use crate::{
    audit::{Event, Level},
    resources::{rank_response_units, ResponseUnit, SessionStatus},
    scenarios::{Kind, Line, Scenario, Speaker, Step},
};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashMap, error::Error, fmt};

mod decisions;
pub use decisions::{FactReview, FallbackAction, RecordField, RecordReview, Role};

pub trait Timeline {
    fn now(&mut self) -> String;
    fn new_id(&mut self) -> String;
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FactObservation {
    value: String,
    confidence: f64,
    status: String,
    source_line_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    assertion: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Fact {
    key: String,
    label: String,
    #[serde(flatten)]
    observation: FactObservation,
    #[serde(skip_serializing_if = "Option::is_none")]
    history: Option<Vec<FactObservation>>,
    #[serde(flatten)]
    extra: HashMap<String, Value>,
}

impl Fact {
    pub fn key(&self) -> &str {
        &self.key
    }
    pub fn label(&self) -> &str {
        &self.label
    }
    pub fn value(&self) -> &str {
        &self.observation.value
    }
    pub fn status(&self) -> &str {
        &self.observation.status
    }
    pub fn source_line_id(&self) -> &str {
        &self.observation.source_line_id
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unit {
    id: String,
    eta_minutes: f64,
    distance_km: f64,
    available: bool,
    capabilities: Vec<String>,
    recommended: bool,
    reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    eligible: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    exclusion_reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    rank: Option<usize>,
    #[serde(flatten)]
    extra: HashMap<String, Value>,
}

impl Unit {
    pub fn id(&self) -> &str {
        &self.id
    }
    pub fn recommended(&self) -> bool {
        self.recommended
    }
    pub fn selectable(&self) -> bool {
        self.available && self.eligible != Some(false)
    }
    pub fn reason(&self) -> &str {
        &self.reason
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    id: String,
    classification: String,
    summary: String,
    location: String,
    caller: String,
    people: String,
    hazards: String,
    response: String,
    completeness: u32,
    status: RecordStatus,
    unconfirmed_fields: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    revision: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    field_sources: Option<HashMap<String, Vec<String>>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    operator_edited_fields: Option<Vec<String>>,
    #[serde(flatten)]
    extra: HashMap<String, Value>,
}

impl Record {
    pub fn unconfirmed_fields(&self) -> &[String] {
        &self.unconfirmed_fields
    }
    pub fn approved(&self) -> bool {
        matches!(self.status, RecordStatus::Approved)
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum RecordStatus {
    Draft,
    Approved,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
struct EventDraft {
    actor: String,
    action: String,
    detail: String,
    level: Level,
    #[serde(skip_serializing_if = "Option::is_none")]
    evidence: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
struct SessionEvent {
    id: String,
    timestamp: String,
    #[serde(flatten)]
    event: EventDraft,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Workflow {
    Scenario,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Session {
    id: String,
    scenario_id: String,
    workflow_mode: Workflow,
    required_capabilities: Vec<String>,
    created_at: String,
    updated_at: String,
    status: SessionStatus,
    step_index: i32,
    transcript: Vec<Line>,
    facts: Vec<Fact>,
    guidance: Vec<Value>,
    locations: Vec<Value>,
    resources: Vec<Unit>,
    #[serde(skip_serializing_if = "Option::is_none")]
    record: Option<Record>,
    audit: Vec<SessionEvent>,
    manual_mode: bool,
    dispatch_approved: bool,
    dispatch_rejected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    warning: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    id: String,
    scenario_id: String,
    created_at: String,
    updated_at: String,
    status: SessionStatus,
    transcript_lines: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    record_status: Option<RecordStatus>,
    #[serde(skip_serializing_if = "Option::is_none")]
    classification: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    location: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    dispatch: Option<SimulatedDecision>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum SimulatedDecision {
    Approved,
    Rejected,
}

impl SessionSummary {
    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn scenario_id(&self) -> &str {
        &self.scenario_id
    }

    pub fn updated_at(&self) -> &str {
        &self.updated_at
    }
}

#[derive(Debug)]
pub enum SimulationError {
    Paused,
    WrongScenario,
    Completed,
    Decision {
        status: u16,
        message: String,
    },
    InvalidCatalogue {
        step_id: String,
        field: String,
        source: serde_json::Error,
    },
}

impl fmt::Display for SimulationError {
    fn fmt(&self, out: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Paused => write!(
                out,
                "Scenario advancement is paused in live, manual, or escalated workflows."
            ),
            Self::WrongScenario => write!(out, "Scenario does not match the session."),
            Self::Completed => write!(out, "The simulation has already completed."),
            Self::Decision { message, .. } => out.write_str(message),
            Self::InvalidCatalogue {
                step_id,
                field,
                source,
            } => write!(out, "Invalid scenario {step_id} {field}: {source}"),
        }
    }
}

impl Error for SimulationError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::InvalidCatalogue { source, .. } => Some(source),
            _ => None,
        }
    }
}

fn evidence<T: DeserializeOwned>(step: &Step, field: &str) -> Result<Option<T>, SimulationError> {
    step.evidence
        .get(field)
        .cloned()
        .map(serde_json::from_value)
        .transpose()
        .map_err(|source| SimulationError::InvalidCatalogue {
            step_id: step.id.clone(),
            field: field.to_owned(),
            source,
        })
}

fn audit_event(
    actor: &str,
    action: &str,
    detail: impl Into<String>,
    level: Level,
    evidence: Option<&str>,
) -> EventDraft {
    EventDraft {
        actor: actor.to_owned(),
        action: action.to_owned(),
        detail: detail.into(),
        level,
        evidence: evidence.map(str::to_owned),
    }
}

impl Session {
    pub fn new(scenario: &Scenario, timeline: &mut impl Timeline) -> Self {
        let timestamp = timeline.now();
        let mut session = Self {
            id: timeline.new_id(),
            scenario_id: scenario.metadata.id.clone(),
            workflow_mode: Workflow::Scenario,
            required_capabilities: scenario
                .metadata
                .required_capabilities
                .clone()
                .unwrap_or_default(),
            created_at: timestamp.clone(),
            updated_at: timestamp,
            status: SessionStatus::Ready,
            step_index: -1,
            transcript: Vec::new(),
            facts: Vec::new(),
            guidance: Vec::new(),
            locations: Vec::new(),
            resources: Vec::new(),
            record: None,
            audit: Vec::new(),
            manual_mode: false,
            dispatch_approved: false,
            dispatch_rejected: false,
            warning: None,
        };
        session.append(
            timeline,
            audit_event(
                "System",
                "Simulation session created",
                format!(
                    "{} loaded with synthetic data only.",
                    scenario.metadata.title
                ),
                Level::Info,
                Some("scenario-catalog-2026.10"),
            ),
        );
        session
    }

    fn append(&mut self, timeline: &mut impl Timeline, event: EventDraft) {
        self.audit.push(SessionEvent {
            id: timeline.new_id(),
            timestamp: timeline.now(),
            event,
        });
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn updated_at(&self) -> &str {
        &self.updated_at
    }

    pub fn scenario_id(&self) -> &str {
        &self.scenario_id
    }

    pub fn transcript(&self) -> &[Line] {
        &self.transcript
    }

    pub fn manual_mode(&self) -> bool {
        self.manual_mode
    }

    pub fn can_advance(&self) -> bool {
        !self.progression_paused() && !self.progression_finished()
    }

    fn progression_paused(&self) -> bool {
        self.manual_mode
            || matches!(
                self.status,
                SessionStatus::Manual | SessionStatus::Escalated
            )
    }

    fn progression_finished(&self) -> bool {
        self.status == SessionStatus::Completed || self.dispatch_approved
    }

    pub fn warning(&self) -> Option<&str> {
        self.warning.as_deref()
    }

    pub fn locations(&self) -> &[Value] {
        &self.locations
    }

    pub fn facts(&self) -> &[Fact] {
        &self.facts
    }

    pub fn record(&self) -> Option<&Record> {
        self.record.as_ref()
    }

    pub fn units(&self) -> &[Unit] {
        &self.resources
    }

    pub fn evidence_revision(&self) -> Option<String> {
        self.audit
            .last()
            .map(|event| format!("{}:{}", self.step_index, event.id))
    }

    pub fn response_approved(&self) -> bool {
        self.dispatch_approved
    }

    pub fn response_rejected(&self) -> bool {
        self.dispatch_rejected
    }

    pub fn record_revision(&self) -> u32 {
        self.record
            .as_ref()
            .and_then(|record| record.revision)
            .unwrap_or(0)
    }

    pub fn preserves_history_of(&self, previous: &Self) -> bool {
        self.id == previous.id
            && self.scenario_id == previous.scenario_id
            && self.created_at == previous.created_at
            && self.audit.starts_with(&previous.audit)
    }

    pub fn audit_events(&self) -> impl ExactSizeIterator<Item = Event<'_>> {
        self.audit.iter().map(|entry| Event {
            id: &entry.id,
            timestamp: &entry.timestamp,
            actor: &entry.event.actor,
            action: &entry.event.action,
            detail: &entry.event.detail,
            level: entry.event.level,
            evidence: entry.event.evidence.as_deref(),
        })
    }

    pub fn record_audio_event(
        &mut self,
        completed: bool,
        detail: String,
        evidence: &str,
        timeline: &mut impl Timeline,
    ) {
        self.updated_at = timeline.now();
        self.append(
            timeline,
            audit_event(
                "System",
                if completed {
                    "Recording completed"
                } else {
                    "Recording started"
                },
                detail,
                Level::Info,
                Some(evidence),
            ),
        );
    }

    pub fn advance(
        &mut self,
        scenario: &Scenario,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        if self.progression_paused() {
            return Err(SimulationError::Paused);
        }
        if self.scenario_id != scenario.metadata.id {
            return Err(SimulationError::WrongScenario);
        }
        if self.progression_finished() {
            return Err(SimulationError::Completed);
        }
        let next = self.step_index + 1;
        let Some(step) = scenario.steps.get(next as usize) else {
            if scenario.metadata.kind == Kind::NonUrgent {
                self.status = SessionStatus::Completed;
            }
            self.updated_at = timeline.now();
            return Ok(());
        };
        let last = next as usize + 1 == scenario.steps.len();
        let status = evidence(step, "status")?.unwrap_or_else(|| {
            if !last {
                SessionStatus::Active
            } else if scenario.metadata.kind == Kind::Emergency {
                SessionStatus::AwaitingApproval
            } else {
                SessionStatus::Completed
            }
        });
        let facts: Option<Vec<Fact>> = evidence(step, "facts")?;
        let guidance = evidence(step, "guidance")?;
        let locations = evidence(step, "locations")?;
        let resources: Option<Vec<Unit>> = evidence(step, "resources")?;
        let record = if self.record.is_none() {
            evidence(step, "record")?
        } else {
            None
        };
        let warning = evidence(step, "warning")?;
        let events: Vec<EventDraft> = step
            .events
            .iter()
            .cloned()
            .map(serde_json::from_value)
            .collect::<Result<_, _>>()
            .map_err(|source| SimulationError::InvalidCatalogue {
                step_id: step.id.clone(),
                field: "events".to_owned(),
                source,
            })?;

        self.updated_at = timeline.now();
        self.step_index = next;
        self.status = status;
        self.transcript.extend(step.transcript.iter().cloned());
        merge_facts(&mut self.facts, facts.unwrap_or_default());
        if let Some(guidance) = guidance {
            self.guidance = guidance;
        }
        if let Some(locations) = locations {
            if !self
                .audit
                .iter()
                .any(|entry| entry.event.action == "Location explicitly verified")
            {
                self.locations = locations;
            }
        }
        if let Some(resources) = resources {
            self.resources = resources;
        }
        self.resources = rank_units(&self.resources, &self.required_capabilities);
        if let Some(record) = record {
            self.record = Some(record);
        }
        self.warning = warning;
        self.manual_mode |= status == SessionStatus::Manual;
        self.append(
            timeline,
            audit_event(
                "System",
                &format!("Step {}: {}", next + 1, step.label),
                format!("Scenario advanced to \"{}\".", step.label),
                Level::Info,
                None,
            ),
        );
        for event in events {
            self.append(timeline, event);
        }

        if self.record.is_none() && last {
            self.record = Some(self.draft());
        }
        if status == SessionStatus::AwaitingApproval
            && !self.dispatch_approved
            && !self.dispatch_rejected
        {
            if let Some(record) = &mut self.record {
                record.hold_response_open();
            }
        }
        Ok(())
    }

    pub fn set_manual_mode(&mut self, enabled: bool, timeline: &mut impl Timeline) {
        self.updated_at = timeline.now();
        self.manual_mode = enabled;
        if !matches!(
            self.status,
            SessionStatus::Escalated | SessionStatus::AwaitingApproval | SessionStatus::Completed
        ) {
            if enabled {
                self.status = SessionStatus::Manual;
            } else if self.status == SessionStatus::Manual {
                self.status = SessionStatus::Active;
            }
        }
        let (action, detail, level) = if enabled {
            (
                "Manual mode enabled",
                "AI recommendations are paused. The operator retains the call workspace.",
                Level::Warning,
            )
        } else {
            (
                "AI assistance resumed",
                "Bounded assistive capabilities are available again.",
                Level::Success,
            )
        };
        self.append(
            timeline,
            audit_event("Operator", action, detail, level, Some("POL-FALLBACK-007")),
        );
    }

    fn draft(&self) -> Record {
        let get = |key| {
            self.facts
                .iter()
                .find(|fact| fact.key == key)
                .map(|fact| &fact.observation)
        };
        let value = |key| get(key).map(|fact| fact.value.as_str());
        let ids = |key| {
            get(key)
                .map(|fact| vec![fact.source_line_id.clone()])
                .unwrap_or_default()
        };
        let caller_lines: Vec<_> = self
            .transcript
            .iter()
            .filter(|line| line.speaker == Speaker::Caller)
            .collect();
        let transcript = caller_lines
            .iter()
            .map(|line| {
                line.translated
                    .as_deref()
                    .filter(|text| !text.is_empty())
                    .unwrap_or(&line.original)
            })
            .collect::<Vec<_>>()
            .join("\n");
        let caller = [value("caller"), value("callback")]
            .into_iter()
            .flatten()
            .filter(|entry| !entry.is_empty())
            .collect::<Vec<_>>()
            .join("; ");
        let verified_location = self
            .locations
            .iter()
            .find(|location| location["verified"] == true)
            .and_then(|location| location["label"].as_str());
        let classification = value("incident").unwrap_or("Not confirmed");
        let summary = if transcript.is_empty() {
            "No caller statements yet"
        } else {
            &transcript
        };
        let location = verified_location
            .or_else(|| value("location"))
            .unwrap_or("Not confirmed");
        let caller = if caller.is_empty() {
            "Not confirmed"
        } else {
            &caller
        };
        let people = value("people")
            .or_else(|| value("patient"))
            .unwrap_or("Not confirmed");
        let hazards = value("hazards").unwrap_or("Not asked");
        let response = "No dispatch decision has been made";
        let placeholders = [
            "Not confirmed",
            "Not asked",
            "No caller statements yet",
            response,
        ];
        let unknowns = [
            ("Classification", classification),
            ("Summary", summary),
            ("Location", location),
            ("Caller", caller),
            ("People", people),
            ("Scene hazards", hazards),
            ("Response", response),
        ]
        .into_iter()
        .filter_map(|(label, value)| placeholders.contains(&value).then_some(label))
        .collect::<Vec<_>>();
        let completeness = (((7 - unknowns.len()) as f64 / 7.0) * 100.0).round() as u32;
        let mut unconfirmed_fields = Vec::new();
        for field in self
            .facts
            .iter()
            .filter(|fact| fact.observation.status != "confirmed")
            .map(|fact| fact.label.as_str())
            .chain(unknowns)
        {
            if !unconfirmed_fields.iter().any(|known| known == field) {
                unconfirmed_fields.push(field.to_owned());
            }
        }
        let field_sources = HashMap::from([
            (
                "summary".to_owned(),
                caller_lines.iter().map(|line| line.id.clone()).collect(),
            ),
            ("location".to_owned(), ids("location")),
            ("caller".to_owned(), ids("caller")),
            ("people".to_owned(), ids("people")),
        ]);
        Record {
            id: format!(
                "INC-DRAFT-{}",
                self.id.chars().take(4).collect::<String>().to_uppercase()
            ),
            classification: classification.to_owned(),
            summary: summary.to_owned(),
            location: location.to_owned(),
            caller: caller.to_owned(),
            people: people.to_owned(),
            hazards: hazards.to_owned(),
            response: response.to_owned(),
            completeness,
            status: RecordStatus::Draft,
            unconfirmed_fields,
            revision: Some(0),
            field_sources: Some(field_sources),
            operator_edited_fields: Some(Vec::new()),
            extra: HashMap::new(),
        }
    }
}

fn merge_facts(current: &mut Vec<Fact>, incoming: Vec<Fact>) {
    for mut fact in incoming {
        if let Some(previous) = current.iter_mut().find(|previous| previous.key == fact.key) {
            if previous.observation.status == "confirmed"
                && previous.observation.source_line_id.starts_with("operator-")
            {
                continue;
            }
            let mut history = previous.history.take().unwrap_or_default();
            history.push(previous.observation.clone());
            history.extend(fact.history.take().unwrap_or_default());
            fact.history = Some(history);
            *previous = fact;
        } else {
            current.push(fact);
        }
    }
}

fn rank_units(units: &[Unit], required: &[String]) -> Vec<Unit> {
    let capabilities: Vec<Vec<_>> = units
        .iter()
        .map(|unit| unit.capabilities.iter().map(String::as_str).collect())
        .collect();
    let inputs: Vec<_> = units
        .iter()
        .enumerate()
        .map(|(index, unit)| ResponseUnit {
            id: &unit.id,
            eta_minutes: unit.eta_minutes,
            distance_km: unit.distance_km,
            capabilities: &capabilities[index],
            available: unit.available,
        })
        .collect();
    let required = required.iter().map(String::as_str).collect::<Vec<_>>();
    rank_response_units(&inputs, &required)
        .into_iter()
        .map(|ranked| {
            let mut unit = units[ranked.source_index].clone();
            unit.eligible = Some(ranked.eligible());
            unit.recommended = ranked.recommended();
            unit.rank = ranked.rank;
            unit.exclusion_reason = ranked.exclusion_reason;
            unit.reason = unit.exclusion_reason.clone().unwrap_or_else(|| {
                format!(
                    "Eligible response option; ETA {} min, distance {} km",
                    unit.eta_minutes, unit.distance_km
                )
            });
            unit
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scenarios::Catalogue;
    use serde_json::to_value;

    #[derive(Default)]
    struct TestTimeline(u32);

    impl Timeline for TestTimeline {
        fn new_id(&mut self) -> String {
            self.0 += 1;
            format!("synthetic-{}", self.0)
        }

        fn now(&mut self) -> String {
            "2026-01-01T00:00:00.000Z".to_owned()
        }
    }

    #[test]
    fn manual_mode_pauses_replay_without_changes_and_resumes_from_same_step() {
        let catalogue = Catalogue::load().unwrap();
        let scenario = catalogue.get("fi-chest-pain").unwrap();
        let mut clock = TestTimeline::default();
        let mut session = Session::new(scenario, &mut clock);
        session.advance(scenario, &mut clock).unwrap();
        session.set_manual_mode(true, &mut clock);
        let paused = to_value(&session).unwrap();
        assert!(matches!(
            session.advance(scenario, &mut clock),
            Err(SimulationError::Paused)
        ));
        assert_eq!(to_value(&session).unwrap(), paused);
        session.set_manual_mode(false, &mut clock);
        session.advance(scenario, &mut clock).unwrap();
        assert_eq!(session.step_index, 1);
        assert_eq!(session.status, SessionStatus::Active);
        let audit = to_value(&session.audit).unwrap();
        let events = audit.as_array().unwrap();
        let previous = paused["audit"].as_array().unwrap();
        assert_eq!(&events[..previous.len()], previous.as_slice());
    }

    #[test]
    fn emergency_replay_never_approves_a_response_or_draft() {
        let catalogue = Catalogue::load().unwrap();
        let scenario = catalogue.get("fi-chest-pain").unwrap();
        let mut clock = TestTimeline::default();
        let mut session = Session::new(scenario, &mut clock);
        for _ in &scenario.steps {
            session.advance(scenario, &mut clock).unwrap();
        }
        assert_eq!(session.status, SessionStatus::AwaitingApproval);
        assert!(!session.dispatch_approved && !session.dispatch_rejected);
        let record = session.record.unwrap();
        assert!(matches!(record.status, RecordStatus::Draft));
        assert!(record
            .unconfirmed_fields
            .iter()
            .any(|field| field == "Response"));
    }

    #[test]
    fn malformed_catalogue_step_does_not_apply_partial_changes() {
        let catalogue = Catalogue::load().unwrap();
        let scenario = catalogue.get("fi-chest-pain").unwrap();
        let mut corrupted: Scenario = serde_json::from_value(to_value(scenario).unwrap()).unwrap();
        corrupted.steps[0].evidence.insert(
            "facts".to_owned(),
            Value::String("invalid facts".to_owned()),
        );
        let mut clock = TestTimeline::default();
        let mut session = Session::new(scenario, &mut clock);
        let original = to_value(&session).unwrap();
        assert!(matches!(
            session.advance(&corrupted, &mut clock),
            Err(SimulationError::InvalidCatalogue { .. })
        ));
        assert_eq!(to_value(&session).unwrap(), original);
    }

    fn played(scenario: &Scenario, clock: &mut TestTimeline) -> Session {
        let mut session = Session::new(scenario, clock);
        for _ in &scenario.steps {
            session.advance(scenario, clock).unwrap();
        }
        session
    }

    #[test]
    fn location_confirmation_releases_only_a_proposal_for_explicit_human_approval() {
        let catalogue = Catalogue::load().unwrap();
        let scenario = catalogue.get("ru-ambiguous-location").unwrap();
        let mut clock = TestTimeline::default();
        let mut session = played(scenario, &mut clock);
        let undecided = to_value(&session).unwrap();
        assert!(session
            .approve_dispatch(Role::Operator, "MED-214", None, &mut clock)
            .is_err());
        assert_eq!(to_value(&session).unwrap(), undecided);
        let location = session.locations[0]["id"].as_str().unwrap().to_owned();
        session
            .verify_location(scenario, Role::Dispatcher, &location, &mut clock)
            .unwrap();
        assert_eq!(session.resources.first().unwrap().id, "MED-214");
        assert!(!session.dispatch_approved);
        let before = to_value(&session).unwrap();
        assert!(matches!(
            session.approve_dispatch(Role::Quality, "MED-214", None, &mut clock),
            Err(SimulationError::Decision { status: 403, .. })
        ));
        assert_eq!(to_value(&session).unwrap(), before);
        session
            .approve_dispatch(Role::Dispatcher, "MED-214", None, &mut clock)
            .unwrap();
        assert!(session.dispatch_approved);
        assert!(matches!(
            session.record.as_ref().unwrap().status,
            RecordStatus::Draft
        ));
        assert!(session
            .audit
            .iter()
            .any(|entry| entry.event.evidence.as_deref() == Some("human-approval-event")));
    }

    #[test]
    fn unsuitable_units_cannot_be_overridden_and_eligible_alternatives_require_a_reason() {
        let catalogue = Catalogue::load().unwrap();
        let scenario = catalogue.get("fi-chest-pain").unwrap();
        let mut clock = TestTimeline::default();
        let mut session = played(scenario, &mut clock);
        let mut alternative = session
            .resources
            .iter()
            .find(|unit| unit.id == "MED-214")
            .unwrap()
            .clone();
        alternative.id = "SYNTHETIC-ALTERNATIVE".to_owned();
        alternative.eta_minutes += 10.0;
        session.resources.push(alternative);
        assert!(session
            .approve_dispatch(
                Role::Supervisor,
                "MED-107",
                Some("Human rationale recorded."),
                &mut clock
            )
            .is_err());
        assert!(session
            .approve_dispatch(
                Role::Supervisor,
                "SYNTHETIC-ALTERNATIVE",
                Some("insufficient"),
                &mut clock
            )
            .is_err());
        assert!(!session.dispatch_approved);
        session
            .approve_dispatch(
                Role::Supervisor,
                "SYNTHETIC-ALTERNATIVE",
                Some("Synthetic access constraints reviewed."),
                &mut clock,
            )
            .unwrap();
        assert!(session
            .audit
            .iter()
            .any(|entry| entry.event.evidence.as_deref() == Some("human-dispatch-override-event")));
    }

    #[test]
    fn new_manual_evidence_reopens_record_review_without_changing_dispatch_decision() {
        let catalogue = Catalogue::load().unwrap();
        let scenario = catalogue.get("fi-chest-pain").unwrap();
        let mut clock = TestTimeline::default();
        let mut session = played(scenario, &mut clock);
        session
            .approve_dispatch(Role::Dispatcher, "MED-214", None, &mut clock)
            .unwrap();
        let fields = session.record.as_ref().unwrap().unconfirmed_fields.clone();
        let acknowledged = fields.iter().map(String::as_str).collect::<Vec<_>>();
        let review = RecordReview {
            role: Role::Dispatcher,
            acknowledged_fields: &acknowledged,
            note: "Retained unknowns for synthetic review.",
        };
        session.approve_record(Some(review), &mut clock).unwrap();
        assert!(session
            .add_manual_transcript("Manual note without fallback", &mut clock)
            .is_err());
        session.set_manual_mode(true, &mut clock);
        let reviewed_revision = session.record.as_ref().unwrap().revision;
        session
            .add_manual_transcript(" Additional synthetic information. ", &mut clock)
            .unwrap();
        let record = session.record.as_ref().unwrap();
        assert_eq!(record.revision, Some(reviewed_revision.unwrap() + 1));
        assert!(!record.extra.contains_key("reviewedBy"));
        assert!(matches!(record.status, RecordStatus::Draft));
        assert!(session.dispatch_approved && !session.dispatch_rejected);
        assert_eq!(
            session.transcript.last().unwrap().original,
            "[Manual fallback note] Additional synthetic information."
        );
    }
}
