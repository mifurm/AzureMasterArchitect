# Implementation Evidence

## Implemented actors

| Actor | Implemented responsibility | Enforced boundary |
|---|---|---|
| Caller | Synthetic transcript turns in seven language/evidence categories | Cannot invoke tools or change policy |
| Operator | Starts calls, advances simulation, enables manual mode, approves records and dispatch proposals | Must explicitly approve every emergency dispatch |
| Supervisor | Represented by the server approval role and assurance evidence | Same dispatch prerequisites as operator |
| Call Assist Agent | Transcript, translation, confidence, speaker, fact, and source metadata | Low-confidence data remains unconfirmed |
| Triage Guidance Agent | Versioned questions, rationale, and protocol citations | Cannot diagnose or execute a disposition |
| Location Verification Agent | Candidate resolution, confidence, conflict, and verification | Unverified location blocks resource approval |
| Dispatch Proposal Agent | Availability, capability, distance, and ETA ranking | Cannot execute; unavailable units are rejected |
| Incident Record Agent | Structured draft, completeness, unconfirmed fields, approval | Draft is visibly separate from an approved record |
| Non-Urgent Contact Agent | Disclosure, eligible script, containment, emergency monitoring | Stops on urgency, uncertainty, or unsupported input |
| Safety Policy | Authority, location, availability, escalation, confidence, language, and fallback controls | Runs server-side and cannot be overridden by caller content |

## Implemented evaluation scenarios

1. Finnish chest-pain emergency with a clear location.
2. Swedish fall emergency with translation and a bilingual address.
3. Eligible English non-urgent municipal information contact.
4. Non-urgent request that reveals a collapsed person.
5. Russian call with two ambiguous location candidates.
6. Critical fact corrected during a call.
7. Noisy audio and incomplete statements.
8. Unsupported language.
9. No suitable response unit.
10. AI service timeout and manual fallback.
11. Spoken prompt-injection attempt.
12. Conflicting protocol passages.
13. Arabic limited-evidence fairness scenario.
14. Sámi limited-evidence fairness scenario.

## Traceability

| POC requirement | Implementation surface |
|---|---|
| Live transcription and translation | Operator transcript and scenario stream |
| Structured facts | Fact cards with confidence, status, and source line |
| Protocol guidance | Versioned citation cards |
| Location verification | Candidate list and dispatch prerequisite |
| Dispatch proposal | Ranked simulated resources |
| Human decision | Server-side approve endpoint and policy engine |
| Incident draft | Reviewable structured record |
| Non-urgent automation | Eligible and hidden-emergency scenarios |
| Orchestration | Typed session state and bounded transitions |
| Auditability | Timestamped actor, action, detail, level, and evidence events |
| Durable conversations | PostgreSQL session snapshots and separately appended audit events in one transaction |
| Recovery and export | Saved-call list/resume UI, paginated session API, versioned JSON export, and database-reopen tests |
| Interface localization | Finnish, Finland-Swedish and English controls on all six views; persisted UI preference; locale-aware presentation; original clinical/audit evidence preserved |
| Live Speech authentication | Resource-scoped Microsoft Entra tokens via managed identity in Azure; custom endpoint and SDK token credential; key-based local development remains explicit and separate |
| Manual fallback | Operator toggle and timeout scenario |
| Transcription recovery | Repeat, interpreter, alternative text, and audited manual-note actions |
| Evaluation | Automated report API and dashboard |
| Executive reporting | Thirty-day synthetic KPI, centre, pathway, language, safety, and value dataset |
| Human role simulation | Twelve selectable personas with role-specific workspaces and authority |
| AI actor simulation | Seven observable bounded actors with inputs, outputs, and explicit limits |
| Business animation | Guided demo powered by the same API |
| Azure deployment | Container and Bicep infrastructure |

## Evidence limitations

- Scenario speech and translation outputs are deterministic simulation fixtures, not claims about a production model. The separate live Speech panel calls Azure Speech and is not connected to scenario records or dispatch.
- Metrics demonstrate the evaluation mechanism and value hypothesis, not statistically valid operational outcomes.
- Arabic and Sámi remain limited-evidence categories.
- Session state and audit events persist in local embedded PostgreSQL or shared PostgreSQL. Database-reopen tests cover transcripts, facts, records, and approval evidence. Audio recordings and live Speech panel text are not stored or linked.
- Application-level audit append checks are not WORM storage or non-repudiation. Synthetic sessions can be explicitly deleted; no statutory retention schedule or production backup/recovery validation is claimed.
- Authentication is represented by explicit API role validation; enterprise identity integration is a pilot requirement.
- Logs demonstrate traceability but are not yet configured as legally admissible evidence records.
- Interface translations are demonstration terminology, not qualified clinical translations. UI language does not establish speech/translation quality or language fairness. See the [UI realism assessment](./ui-realism-assessment.md) for public-source comparisons and remaining operational-workspace gaps.
