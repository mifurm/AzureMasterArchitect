use northstar_domain::{
    scenarios::Catalogue,
    simulation::{
        FactReview, FallbackAction, RecordField, RecordReview, Role, Session, SimulationError,
        Timeline,
    },
};
use serde::{Deserialize, Serialize};
use std::io::{BufWriter, Write};

#[derive(Default)]
struct ParityTimeline(u64);

impl Timeline for ParityTimeline {
    fn now(&mut self) -> String {
        "2026-01-01T00:00:00.000Z".to_owned()
    }

    fn new_id(&mut self) -> String {
        self.0 += 1;
        format!("a1000000-0000-4000-8000-{:012x}", self.0)
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let catalogue = Catalogue::load()?;
    if std::env::args().nth(1).as_deref() == Some("--decisions") {
        return decisions(&catalogue);
    }
    let mut output = BufWriter::new(std::io::stdout().lock());
    let mut timeline = ParityTimeline::default();
    for summary in catalogue.summaries() {
        let scenario = catalogue
            .get(&summary.metadata.id)
            .expect("catalogue summary has an entry");
        let mut session = Session::new(scenario, &mut timeline);
        serde_json::to_writer(&mut output, &session)?;
        writeln!(output)?;
        for _ in &scenario.steps {
            match session.advance(scenario, &mut timeline) {
                Ok(()) => {
                    serde_json::to_writer(&mut output, &session)?;
                    writeln!(output)?;
                }
                Err(SimulationError::Paused | SimulationError::Completed) => break,
                Err(error) => return Err(error.into()),
            }
        }
    }
    output.flush()?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Case {
    scenario_id: String,
    actions: Vec<Action>,
}

#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum Action {
    ApproveDispatch {
        role: Role,
        unit: String,
        reason: Option<String>,
    },
    RejectDispatch {
        role: Role,
        reason: String,
    },
    ApproveRecord {
        role: Role,
        acknowledged: Vec<String>,
        note: String,
    },
    VerifyLocation {
        role: Role,
        id: String,
    },
    EditRecord {
        role: Role,
        fields: Vec<(RecordField, String)>,
    },
    ConfirmFact {
        role: Role,
        key: String,
        value: String,
        expected: Option<String>,
    },
    ManualMode {
        enabled: bool,
    },
    ManualTranscript {
        text: String,
    },
    OperatorNote {
        text: String,
    },
    Fallback {
        action: FallbackAction,
    },
}

#[derive(Serialize)]
struct ResultFrame<'a> {
    session: &'a Session,
    error: Option<(u16, String)>,
}

fn decisions(catalogue: &Catalogue) -> Result<(), Box<dyn std::error::Error>> {
    let cases: Vec<Case> = serde_json::from_reader(std::io::stdin().lock())?;
    let mut output = BufWriter::new(std::io::stdout().lock());
    let mut timeline = ParityTimeline::default();
    for case in cases {
        let scenario = catalogue
            .get(&case.scenario_id)
            .ok_or("Unknown synthetic scenario")?;
        let mut session = Session::new(scenario, &mut timeline);
        for _ in &scenario.steps {
            match session.advance(scenario, &mut timeline) {
                Ok(()) => {}
                Err(SimulationError::Paused | SimulationError::Completed) => break,
                Err(error) => return Err(error.into()),
            }
        }
        for action in case.actions {
            let result = match action {
                Action::ApproveDispatch { role, unit, reason } => {
                    session.approve_dispatch(role, &unit, reason.as_deref(), &mut timeline)
                }
                Action::RejectDispatch { role, reason } => {
                    session.reject_dispatch(role, &reason, &mut timeline)
                }
                Action::ApproveRecord {
                    role,
                    acknowledged,
                    note,
                } => {
                    let fields = acknowledged.iter().map(String::as_str).collect::<Vec<_>>();
                    session.approve_record(
                        Some(RecordReview {
                            role,
                            acknowledged_fields: &fields,
                            note: &note,
                        }),
                        &mut timeline,
                    )
                }
                Action::VerifyLocation { role, id } => {
                    session.verify_location(scenario, role, &id, &mut timeline)
                }
                Action::EditRecord { role, fields } => {
                    let fields = fields
                        .iter()
                        .map(|(field, value)| (*field, value.as_str()))
                        .collect::<Vec<_>>();
                    session.edit_record(&fields, role, &mut timeline)
                }
                Action::ConfirmFact {
                    role,
                    key,
                    value,
                    expected,
                } => session.confirm_fact(
                    role,
                    &key,
                    &value,
                    FactReview {
                        expected_source_line_id: expected.as_deref(),
                        ..FactReview::default()
                    },
                    &mut timeline,
                ),
                Action::ManualMode { enabled } => {
                    session.set_manual_mode(enabled, &mut timeline);
                    Ok(())
                }
                Action::ManualTranscript { text } => {
                    session.add_manual_transcript(&text, &mut timeline)
                }
                Action::OperatorNote { text } => session.add_operator_note(&text, &mut timeline),
                Action::Fallback { action } => {
                    session.record_fallback(action, &mut timeline);
                    Ok(())
                }
            };
            let error = match result {
                Ok(()) => None,
                Err(SimulationError::Decision { status, message }) => Some((status, message)),
                Err(error) => return Err(error.into()),
            };
            serde_json::to_writer(
                &mut output,
                &ResultFrame {
                    session: &session,
                    error,
                },
            )?;
            writeln!(output)?;
        }
    }
    output.flush()?;
    Ok(())
}
