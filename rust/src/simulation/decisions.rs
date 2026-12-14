use super::*;
use crate::{
    resources::{js_whitespace, Assertion},
    scenarios::Language,
};
use serde_json::json;

const REJECTION_PREFIX: &str = "Proposal rejected by human ";
const AWAITING_DECISION: &str = "; dispatch requires operator approval";
const CLOSED_UNDECIDED: &str = "; closed without an operator decision";

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Role {
    Caller,
    Operator,
    Dispatcher,
    Supervisor,
    Quality,
    HospitalClinician,
    Executive,
    ProtocolOwner,
    Governance,
    Administrator,
    LanguageSpecialist,
    EmployeeRepresentative,
}

impl Role {
    pub fn claim(self) -> &'static str {
        match self {
            Self::Caller => "caller",
            Self::Operator => "operator",
            Self::Dispatcher => "dispatcher",
            Self::Supervisor => "supervisor",
            Self::Quality => "quality",
            Self::HospitalClinician => "hospital-clinician",
            Self::Executive => "executive",
            Self::ProtocolOwner => "protocol-owner",
            Self::Governance => "governance",
            Self::Administrator => "administrator",
            Self::LanguageSpecialist => "language-specialist",
            Self::EmployeeRepresentative => "employee-representative",
        }
    }

    fn authorised(self) -> Result<(&'static str, &'static str), SimulationError> {
        match self {
            Self::Operator => Ok(("operator", "Operator")),
            Self::Dispatcher => Ok(("dispatcher", "Dispatcher")),
            Self::Supervisor => Ok(("supervisor", "Supervisor")),
            _ => Err(denial(
                403,
                "This action requires an operator, dispatcher, or supervisor role.",
            )),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum RecordField {
    Classification,
    Summary,
    Location,
    Caller,
    People,
    Hazards,
    Response,
}

impl RecordField {
    pub const ALL: [Self; 7] = [
        Self::Classification,
        Self::Summary,
        Self::Location,
        Self::Caller,
        Self::People,
        Self::Hazards,
        Self::Response,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Self::Classification => "classification",
            Self::Summary => "summary",
            Self::Location => "location",
            Self::Caller => "caller",
            Self::People => "people",
            Self::Hazards => "hazards",
            Self::Response => "response",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Classification => "Classification",
            Self::Summary => "Summary",
            Self::Location => "Location",
            Self::Caller => "Caller",
            Self::People => "People",
            Self::Hazards => "Scene hazards",
            Self::Response => "Response",
        }
    }

    pub fn read(self, record: &Record) -> &str {
        match self {
            Self::Classification => &record.classification,
            Self::Summary => &record.summary,
            Self::Location => &record.location,
            Self::Caller => &record.caller,
            Self::People => &record.people,
            Self::Hazards => &record.hazards,
            Self::Response => &record.response,
        }
    }

    fn write(self, record: &mut Record, value: String) {
        *match self {
            Self::Classification => &mut record.classification,
            Self::Summary => &mut record.summary,
            Self::Location => &mut record.location,
            Self::Caller => &mut record.caller,
            Self::People => &mut record.people,
            Self::Hazards => &mut record.hazards,
            Self::Response => &mut record.response,
        } = value;
    }
}

#[derive(Default)]
pub struct FactReview<'a> {
    pub assertion: Option<Assertion>,
    pub expected_source_line_id: Option<&'a str>,
}

pub struct RecordReview<'a> {
    pub role: Role,
    pub acknowledged_fields: &'a [&'a str],
    pub note: &'a str,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum FallbackAction {
    RequestRepeat,
    Interpreter,
    TextChannel,
}

fn denial(status: u16, message: impl Into<String>) -> SimulationError {
    SimulationError::Decision {
        status,
        message: message.into(),
    }
}

fn bad_request(message: impl Into<String>) -> SimulationError {
    denial(400, message)
}

fn clean(value: &str) -> &str {
    value.trim_matches(js_whitespace)
}

fn meaningful(value: &str) -> bool {
    value.encode_utf16().count() >= 10
        && value
            .split(js_whitespace)
            .filter(|word| !word.is_empty())
            .nth(1)
            .is_some()
}

fn settles(value: &str) -> bool {
    ![
        "Not confirmed",
        "Not asked",
        "No caller statements yet",
        "No dispatch decision has been made",
    ]
    .contains(&value)
        && !value.starts_with(REJECTION_PREFIX)
}

impl Record {
    fn invalidate_review(&mut self) -> Result<(), SimulationError> {
        self.revision = Some(
            self.revision
                .unwrap_or(0)
                .checked_add(1)
                .ok_or_else(|| denial(500, "Incident record revision overflow."))?,
        );
        self.status = RecordStatus::Draft;
        for field in ["reviewedBy", "reviewedAt", "reviewNote"] {
            self.extra.remove(field);
        }
        Ok(())
    }

    pub(super) fn hold_response_open(&mut self) {
        if !self
            .unconfirmed_fields
            .iter()
            .any(|field| field == "Response")
        {
            self.unconfirmed_fields.push("Response".to_owned());
        }
    }
}

impl Session {
    pub fn can_decide(&self) -> bool {
        !self.manual_mode
            && !self.dispatch_approved
            && !self.dispatch_rejected
            && self.status == SessionStatus::AwaitingApproval
    }

    fn settle_item(&mut self, label: &str) {
        if let Some(record) = &mut self.record {
            record.unconfirmed_fields.retain(|field| field != label);
        }
    }

    pub fn edit_record(
        &mut self,
        changes: &[(RecordField, &str)],
        role: Role,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        let (_, actor) = role.authorised()?;
        let mut record = self
            .record
            .clone()
            .ok_or_else(|| bad_request("No incident record draft is available."))?;
        let mut normalized = Vec::new();
        for &(field, value) in changes {
            let value = clean(value);
            if value.is_empty()
                || value.encode_utf16().count() > 10_000
                || normalized.iter().any(|(existing, _)| *existing == field)
            {
                return Err(bad_request("Only editable record fields with nonempty text up to 10000 characters are accepted."));
            }
            normalized.push((field, value));
        }
        normalized.retain(|&(field, value)| field.read(&record) != value);
        if normalized.is_empty() {
            return Ok(());
        }
        record.invalidate_review()?;
        for (field, value) in normalized {
            let event_id = timeline.new_id();
            let event = audit_event(actor, "Incident record field updated", format!(
                "{}: \"{}\" → \"{value}\". Previous source references retained; human review required.",
                field.name(), field.read(&record)
            ), Level::Info, Some("record-edit-event"));
            self.audit.push(SessionEvent {
                id: event_id.clone(),
                timestamp: timeline.now(),
                event,
            });
            let edited = record.operator_edited_fields.get_or_insert_with(Vec::new);
            if !edited.iter().any(|entry| entry == field.name()) {
                edited.push(field.name().to_owned());
            }
            record
                .field_sources
                .get_or_insert_with(HashMap::new)
                .entry(field.name().to_owned())
                .or_default()
                .push(event_id);
            if settles(value) {
                record
                    .unconfirmed_fields
                    .retain(|label| label != field.label());
            }
            field.write(&mut record, value.to_owned());
        }
        self.record = Some(record);
        self.updated_at = timeline.now();
        Ok(())
    }

    pub fn approve_record(
        &mut self,
        review: Option<RecordReview<'_>>,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        let review =
            review.ok_or_else(|| bad_request("Explicit human record review is required."))?;
        let (role, actor) = review.role.authorised()?;
        let record = self
            .record
            .as_mut()
            .ok_or_else(|| bad_request("No incident record draft is available."))?;
        if RecordField::ALL
            .iter()
            .any(|field| clean(field.read(record)).is_empty())
        {
            return Err(bad_request(
                "Every required incident record field must be nonempty; retain explicit unknowns.",
            ));
        }
        if record
            .unconfirmed_fields
            .iter()
            .any(|field| !review.acknowledged_fields.contains(&field.as_str()))
        {
            return Err(bad_request(
                "Explicit acknowledgement of every unconfirmed field is required.",
            ));
        }
        let note = clean(review.note);
        if !record.unconfirmed_fields.is_empty() && !meaningful(note) {
            return Err(bad_request(
                "A meaningful review note is required while uncertainties remain.",
            ));
        }
        if !self.dispatch_approved && !self.dispatch_rejected {
            if let Some(prefix) = record.response.strip_suffix(AWAITING_DECISION) {
                record.response = format!("{prefix}{CLOSED_UNDECIDED}");
            }
        }
        self.updated_at = timeline.now();
        record.status = RecordStatus::Approved;
        record.extra.insert("reviewedBy".to_owned(), json!(role));
        record
            .extra
            .insert("reviewedAt".to_owned(), json!(timeline.now()));
        record.extra.insert("reviewNote".to_owned(), json!(note));
        let uncertain = if record.unconfirmed_fields.is_empty() {
            "none".to_owned()
        } else {
            record.unconfirmed_fields.join(", ")
        };
        let detail = format!(
            "Role {role} reviewed revision {}; acknowledged uncertainties: {uncertain}. {note}",
            record.revision.unwrap_or(0)
        );
        self.append(
            timeline,
            audit_event(
                actor,
                "Incident record approved",
                detail,
                Level::Success,
                Some("record-approval-event"),
            ),
        );
        Ok(())
    }

    pub fn approve_dispatch(
        &mut self,
        role: Role,
        unit_id: &str,
        override_reason: Option<&str>,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        let (role_name, actor) = role.authorised()?;
        if self.manual_mode {
            return Err(bad_request(
                "Dispatch proposals are unavailable in manual mode.",
            ));
        }
        if !self.can_decide() {
            return Err(bad_request("No dispatch proposal is awaiting approval."));
        }
        let mut resolved = self
            .locations
            .iter()
            .filter(|location| location["verified"] == true);
        let Some(location) = resolved
            .next()
            .and_then(|location| location["label"].as_str())
        else {
            return Err(bad_request(
                "Dispatch approval is blocked until the location is verified.",
            ));
        };
        if resolved.next().is_some() {
            return Err(bad_request(
                "Dispatch approval is blocked until the location is verified.",
            ));
        }
        let location = location.to_owned();
        let ranked = rank_units(&self.resources, &self.required_capabilities);
        let unit = ranked
            .iter()
            .find(|candidate| candidate.id == unit_id)
            .filter(|candidate| candidate.available)
            .ok_or_else(|| bad_request("The selected response unit is not available."))?;
        if let Some(reason) = &unit.exclusion_reason {
            return Err(bad_request(format!(
                "The selected response unit is unsuitable: {reason}."
            )));
        }
        let reason = override_reason.map(clean).unwrap_or_default();
        if !unit.recommended && !meaningful(reason) {
            return Err(bad_request(
                "Selecting an eligible alternative requires a meaningful override reason.",
            ));
        }
        if self.record.is_some() {
            self.edit_record(
                &[
                    (
                        RecordField::Response,
                        &format!("{unit_id} approved by human {role_name}"),
                    ),
                    (RecordField::Location, &location),
                ],
                role,
                timeline,
            )?;
        }
        self.updated_at = timeline.now();
        self.status = SessionStatus::Completed;
        self.dispatch_approved = true;
        if !unit.recommended {
            let recommended = ranked
                .iter()
                .find(|candidate| candidate.recommended)
                .map_or("undefined", |candidate| candidate.id.as_str());
            let rank = unit.rank.expect("eligible unit has a rank");
            self.append(timeline, audit_event(actor, "Response recommendation overridden", format!(
                "Role {role_name} explicitly selected eligible alternative {unit_id} (rank {rank}) instead of recommended {recommended}. Reason: {reason}",
            ), Level::Warning, Some("human-dispatch-override-event")));
        }
        self.resources = ranked;
        self.append(timeline, audit_event(actor, "Simulated dispatch approved",
            format!("{unit_id} was explicitly approved by role {role_name} for {location}. No live dispatch endpoint exists."),
            Level::Success, Some("human-approval-event")));
        self.append(
            timeline,
            audit_event(
                "Safety Policy",
                "Dispatch gate opened",
                "Role, location, unit availability, and explicit approval checks passed.",
                Level::Success,
                Some("POL-DISPATCH-001"),
            ),
        );
        Ok(())
    }

    pub fn reject_dispatch(
        &mut self,
        role: Role,
        reason: &str,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        let (role_name, actor) = role.authorised()?;
        if !self.can_decide() {
            return Err(bad_request("No dispatch proposal is awaiting a decision."));
        }
        let reason = clean(reason);
        if reason.is_empty() {
            return Err(bad_request(
                "A rejection reason is required for auditability.",
            ));
        }
        let mut next = self.clone();
        next.updated_at = timeline.now();
        next.status = SessionStatus::Manual;
        next.manual_mode = true;
        next.dispatch_rejected = true;
        next.append(
            timeline,
            audit_event(
                actor,
                "Dispatch proposal rejected",
                reason,
                Level::Warning,
                Some("human-rejection-event"),
            ),
        );
        if next.record.is_some() {
            let response =
                format!("{REJECTION_PREFIX}{role_name}. Response by hand: not recorded.");
            next.edit_record(&[(RecordField::Response, &response)], role, timeline)?;
            if let Some(record) = &mut next.record {
                record.hold_response_open();
            }
        }
        *self = next;
        Ok(())
    }

    pub fn confirm_fact(
        &mut self,
        role: Role,
        key: &str,
        value: &str,
        review: FactReview<'_>,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        let (role_name, actor) = role.authorised()?;
        let index = self
            .facts
            .iter()
            .position(|fact| fact.key == key)
            .ok_or_else(|| bad_request("The selected fact does not exist."))?;
        let value = clean(value);
        if value.is_empty() || value.encode_utf16().count() > 10_000 {
            return Err(bad_request(
                "A nonempty fact value up to 10000 characters is required.",
            ));
        }
        let existing = &self.facts[index];
        if review.expected_source_line_id.is_some_and(|expected| {
            !expected.is_empty() && expected != existing.observation.source_line_id
        }) {
            return Err(denial(
                409,
                "The fact source changed. Review the latest source before confirming it.",
            ));
        }
        let assertion = review
            .assertion
            .map(|value| match value {
                Assertion::Present => "present",
                Assertion::Absent => "absent",
                Assertion::Uncertain => "uncertain",
            })
            .or(existing.observation.assertion.as_deref());
        if assertion == Some("uncertain") {
            return Err(bad_request(
                "Resolve whether the finding is present or absent before confirming it.",
            ));
        }
        if existing.observation.assertion.as_deref() == Some("uncertain")
            && value == existing.observation.value
        {
            return Err(bad_request(
                "Replace the uncertain fact text with the reviewed finding before confirming it.",
            ));
        }
        let mut next = self.clone();
        let source = format!("operator-{}", timeline.new_id());
        let assertion_detail = assertion
            .map(|assertion| format!(" as {assertion}"))
            .unwrap_or_default();
        next.append(
            timeline,
            audit_event(
                actor,
                "Fact explicitly confirmed",
                format!(
                    "{key}: \"{}\" → \"{value}\" confirmed by {role_name}{assertion_detail}.",
                    existing.observation.value
                ),
                Level::Info,
                Some(&source),
            ),
        );
        next.updated_at = timeline.now();
        let fact = &mut next.facts[index];
        fact.history
            .get_or_insert_with(Vec::new)
            .push(fact.observation.clone());
        fact.observation = FactObservation {
            value: value.to_owned(),
            confidence: 1.0,
            status: "confirmed".to_owned(),
            source_line_id: source.clone(),
            assertion: assertion.map(str::to_owned),
        };
        next.add_operator_line(
            source,
            format!(
                "[Human confirmation by {role_name}] {}: {value}",
                existing.label
            ),
            true,
        );
        let field = if key == "patient" {
            Some(RecordField::People)
        } else {
            RecordField::ALL
                .into_iter()
                .find(|field| field.name() == key)
        };
        if let (Some(field), Some(_)) = (field, &next.record) {
            next.edit_record(&[(field, value)], role, timeline)?;
        }
        next.settle_item(&existing.label);
        if existing.observation.status == "conflict"
            && next
                .warning
                .as_ref()
                .is_some_and(|warning| warning.to_ascii_lowercase().contains("conflict"))
            && !next
                .facts
                .iter()
                .any(|fact| fact.observation.status == "conflict")
        {
            next.warning = None;
        }
        next.invalidate_approved_record()?;
        *self = next;
        Ok(())
    }

    fn invalidate_approved_record(&mut self) -> Result<(), SimulationError> {
        if let Some(record) = &mut self.record {
            if matches!(record.status, RecordStatus::Approved) {
                record.invalidate_review()?;
            }
        }
        Ok(())
    }

    fn add_operator_line(&mut self, id: String, original: String, marked_manual: bool) {
        let (at_seconds, language) = self
            .transcript
            .last()
            .map_or((0.0, Language::Finnish), |line| {
                (line.at_seconds, line.language)
            });
        self.transcript.push(Line {
            id,
            at_seconds: at_seconds + 1.0,
            speaker: Speaker::Operator,
            original,
            language,
            confidence: 1.0,
            translated: None,
            extra: if marked_manual {
                HashMap::from([("source".to_owned(), json!("manual"))])
            } else {
                HashMap::new()
            },
        });
    }

    pub fn verify_location(
        &mut self,
        scenario: &Scenario,
        role: Role,
        candidate_id: &str,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        let (role_name, actor) = role.authorised()?;
        if scenario.metadata.id != self.scenario_id {
            return Err(SimulationError::WrongScenario);
        }
        let candidate = self
            .locations
            .iter()
            .find(|location| location["id"] == candidate_id)
            .ok_or_else(|| bad_request("The selected location candidate does not exist."))?;
        if self.dispatch_approved && candidate["verified"] != true {
            return Err(bad_request("A unit has already been alerted to the verified address, so it cannot be changed here. Correct it where the unit was alerted and note it in the record."));
        }
        let label = candidate["label"]
            .as_str()
            .ok_or_else(|| denial(500, "Scenario location is missing a label."))?;
        let mut next = self.clone();
        next.updated_at = timeline.now();
        for location in &mut next.locations {
            let data = location
                .as_object_mut()
                .ok_or_else(|| denial(500, "Invalid scenario location."))?;
            let verified = data.get("id").is_some_and(|id| id == candidate_id);
            data.insert("verified".to_owned(), json!(verified));
        }
        next.append(timeline, audit_event(actor, "Location explicitly verified",
            format!("{candidate_id}: {label} selected by {role_name}; other candidates are unverified."),
            Level::Info, Some(candidate_id)));
        if next.facts.iter().any(|fact| fact.key == "location") {
            next.confirm_fact(role, "location", label, FactReview::default(), timeline)?;
        } else {
            next.add_operator_line(
                format!("operator-{}", timeline.new_id()),
                format!("[Human location verification by {role_name}] {candidate_id}: {label}"),
                true,
            );
        }
        if next.record.is_some() {
            next.edit_record(&[(RecordField::Location, label)], role, timeline)?;
            next.settle_item("Location");
            next.invalidate_approved_record()?;
        }
        next.release_proposal(scenario, timeline)?;
        *self = next;
        Ok(())
    }

    pub fn add_manual_transcript(
        &mut self,
        text: &str,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        if !self.manual_mode {
            return Err(bad_request(
                "Manual transcript entry is available only in manual fallback mode.",
            ));
        }
        let text = clean(text);
        if text.is_empty() {
            return Err(bad_request("Manual transcript text is required."));
        }
        self.invalidate_approved_record()?;
        self.updated_at = timeline.now();
        self.add_operator_line(
            format!("manual-{}", timeline.new_id()),
            format!("[Manual fallback note] {text}"),
            false,
        );
        self.append(
            timeline,
            audit_event(
                "Operator",
                "Manual transcript note added",
                text,
                Level::Success,
                Some("manual-fallback-entry"),
            ),
        );
        Ok(())
    }

    pub fn add_operator_note(
        &mut self,
        text: &str,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        let text = clean(text);
        if text.is_empty() {
            return Err(bad_request("A note needs some text."));
        }
        if text.encode_utf16().count() > 500 {
            return Err(bad_request("A note can be at most 500 characters."));
        }
        self.invalidate_approved_record()?;
        self.updated_at = timeline.now();
        self.add_operator_line(
            format!("note-{}", timeline.new_id()),
            format!("[Operator note] {text}"),
            true,
        );
        self.append(
            timeline,
            audit_event(
                "Operator",
                "Operator note added",
                text,
                Level::Info,
                Some("operator-note-entry"),
            ),
        );
        Ok(())
    }

    pub fn record_fallback(&mut self, action: FallbackAction, timeline: &mut impl Timeline) {
        let (name, description) = match action {
            FallbackAction::RequestRepeat => ("request-repeat", "Caller was asked to repeat the critical information slowly and clearly."),
            FallbackAction::Interpreter => ("interpreter", "A human interpreter workflow was requested for the unsupported or low-confidence language."),
            FallbackAction::TextChannel => ("text-channel", "The approved alternative text channel was selected for critical location details."),
        };
        self.updated_at = timeline.now();
        self.manual_mode = true;
        if !matches!(
            self.status,
            SessionStatus::Escalated | SessionStatus::AwaitingApproval
        ) {
            self.status = SessionStatus::Manual;
        }
        self.append(
            timeline,
            audit_event(
                "Operator",
                &format!("Fallback action: {name}"),
                description,
                Level::Warning,
                Some("POL-FALLBACK-007"),
            ),
        );
    }

    fn release_proposal(
        &mut self,
        scenario: &Scenario,
        timeline: &mut impl Timeline,
    ) -> Result<(), SimulationError> {
        if self.manual_mode
            || !matches!(
                self.status,
                SessionStatus::Active | SessionStatus::AwaitingApproval
            )
            || !self.resources.is_empty()
        {
            return Ok(());
        }
        let Some(data) = scenario
            .metadata
            .units_after_location
            .as_ref()
            .filter(|data| !data.is_empty())
        else {
            return Ok(());
        };
        let units: Vec<Unit> = data
            .iter()
            .cloned()
            .map(serde_json::from_value)
            .collect::<Result<_, _>>()
            .map_err(|error| denial(500, format!("Invalid scenario response unit: {error}")))?;
        self.resources = rank_units(&units, &self.required_capabilities);
        self.status = SessionStatus::AwaitingApproval;
        self.warning = None;
        if let Some(first) = self.resources.iter().find(|unit| unit.recommended) {
            self.append(
                timeline,
                audit_event(
                    "Dispatch Proposal Agent",
                    "Unit recommendation created",
                    format!(
                        "{} ranked first by eligibility, capability, distance, and availability.",
                        first.id
                    ),
                    Level::Info,
                    Some("dispatch-rules-v1"),
                ),
            );
        }
        self.append(
            timeline,
            audit_event(
                "Safety Policy",
                "Human decision required",
                "The proposal cannot execute until an operator explicitly approves it.",
                Level::Warning,
                Some("POL-DISPATCH-001"),
            ),
        );
        if !self.dispatch_approved && !self.dispatch_rejected {
            if let Some(record) = &mut self.record {
                record.hold_response_open();
            }
        }
        Ok(())
    }
}
