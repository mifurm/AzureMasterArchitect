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
| Dispatch Proposal Agent | Shared browser/server capability and availability exclusions; deterministic distance/ETA ranking | Cannot execute; unsuitable units fail server approval; alternative choices require human reason |
| Incident Record Agent | Editable source-preserving draft, optimistic revisions, uncertainty checklist and reviewer metadata | Dispatch never approves the record; human edits invalidate review |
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
| Live transcription and translation | Continuous Speech/Translation recognizers, refreshing credentials, provisional versus final events, and saved-call ingestion; scenario replay remains separate |
| Structured facts | Fact cards with confidence, status, and source line |
| Protocol guidance | Validated owner-supplied catalog, confirmed-fact selection, version/citation/source/approval metadata, and explicit missing/conflicting evidence |
| Location verification | Candidate list and dispatch prerequisite |
| Dispatch proposal | Ranked simulated resources |
| Human decision | Server-side approve endpoint and policy engine |
| Incident draft | Extractive live draft, editable fields, source references, uncertainty acknowledgement and separate version-checked approval |
| Non-urgent automation | Eligible and hidden-emergency scenarios |
| Orchestration | Typed session state and bounded transitions |
| Auditability | Timestamped actor, action, detail, level, and evidence events |
| Durable conversations | PostgreSQL session snapshots and separately appended audit events in one transaction |
| Recovery and export | Saved-call list/resume UI, paginated session API, versioned JSON export, and database-reopen tests |
| Synthetic recordings | Separately consented server-gated metadata/chunks, idempotent sequence checks, ownership isolation, reopen durability, audio download and export metadata |
| Browser continuity | Stable-ID ordered transcript outbox and retained operator-note drafts; explicit bounded/storage failures; pending audio remains memory-only |
| Gap loop and timing | Saved assess/act/check/adjust state, explicit closed-call human reassessment, actual processing and roundtrip samples, optional processing budget |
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

- Scenario speech/translation are deterministic fixtures. Continuous FI/SV/EN Azure Speech output now enters a separate live synthetic session, without copying scenario transcripts/facts or claiming operational telephony. The one-phrase laboratory panel remains separate.
- Speaker attribution is manually selected, not provider diarization. Missing recognition confidence becomes zero/manual review. Runtime extraction is bounded multilingual pattern matching and extractive drafting, not a clinically validated general-language model.
- Declared translation target language, source text, assertion and correction history are preserved. Bounded negation/question rules distinguish present/absent/uncertain suggestions and conflicting translations; they do not establish clinical meaning preservation. Human review must resolve uncertain text/assertions and cannot confirm an outdated source.
- Metrics demonstrate the evaluation mechanism and value hypothesis, not statistically valid operational outcomes.
- All language categories remain limited evidence. FI/SV/EN provider integration and UI localization do not establish parity, critical-meaning preservation, or six-language operational support.
- Session state, revisions, and audit events persist in PostgreSQL. Optional synthetic recording chunks and metadata are linked to final turns; export includes metadata, not embedded audio. Database-reopen tests include recording evidence.
- Plaintext browser queues/drafts and memory-only audio are explicitly not operational offline resilience or secure recording integrity. No approved latency SLA or representative six-centre concurrency test is claimed.
- Application-level audit append checks are not WORM storage or non-repudiation. Synthetic sessions can be explicitly deleted; no statutory retention schedule or production backup/recovery validation is claimed.
- Authentication is represented by explicit API role validation; enterprise identity integration is a pilot requirement.
- Logs demonstrate traceability but are not yet configured as legally admissible evidence records.
- Interface translations are demonstration terminology, not qualified clinical translations. UI language does not establish speech/translation quality or language fairness. See the [UI realism assessment](./ui-realism-assessment.md) for public-source comparisons and remaining operational-workspace gaps.

## Implementation-loop acceptance position

| Features | Verified implementation increment | Still required for full scope acceptance |
|---|---|---|
| F01-F03 | Continuous actual provider events, working-language translation, saved source-linked facts/drafts, corrections and safe confidence handling | Representative audio/language/clinical quality and telephony validation; extraction is intentionally bounded |
| F04-F07 | Configurable catalog mechanism, explicit location confirmation, exact bounded demo script and escalation | Approved protocol/script content, authoritative geospatial evidence, qualified safety review |
| F08-F11 | Shared eligibility, reasoned rejection/alternatives, human-only simulated dispatch, editable independent record approval and one live workflow | Real resource adapters, authenticated operational identities, operator acceptance |
| F12-F14 | Actual timing samples, configured overrun fallback, optional durable recording linkage, and human gap closure | Approved multi-stage budgets/load evidence, operational recording integrity/access/retention |
| F15-F19 | Explicit synthetic-only runtime boundary and documented unapproved release stages; bounded continuity aids | Legal/conformity/privacy/security/fairness/resilience owner evidence and approvals |
| F20-F21 | Actionable conflicts, evidence, editable suggestions, challenge/rejection and review controls | Representative uncertainty tests, training and automation-bias/human-factors studies |
| F22-F24 | Correct fixture arithmetic with business targets explicitly unvalidated | Reviewed comparable outcome measurements, denominator, correction burden and safety evidence |
| F25-F27 | Explicit capacity assumptions, executable demo flow, current data-flow boundaries and POC-versus-operational distinctions | Sponsor/audience/timing confirmation, rehearsal and accountable acceptance |

No feature is declared operationally accepted merely because a POC implementation increment is complete. GitHub comments identify source publication, verification and remaining dependencies separately from deployment.

## Verification of the implementation batch

- TypeScript checks, **245 tests across 20 files**, production build, and whitespace validation passed on 20 October 2026.
- Browser regression of the initial workflow batch covered **54 view/language/width combinations plus nine populated record-review layouts**, without page-level horizontal overflow. Keyboard-driven dispatch/record correction/uncertainty acknowledgement/independent acceptance and provider-failure closure were exercised.
- Additional regressions cover FI/SV/EN denied findings, questions, abnormal breathing, translation disagreement/target provenance, earlier emergency context, localized script responses, assertion-aware protocol selection, stale-source API/UI review, and exact 2,000-character manual-note acceptance versus 2,001-character rejection.
- Script version 1.3 additionally rejects entry after earlier unclassified caller/operator content and requires independent original/declared-translation matches for both intent and acknowledgement. An unacknowledged script remains an open gap; escalation/provider failure invalidates its automatic non-urgent classification and restores incident/location gaps. Domain and durable API regressions cover these transitions.
- A supported translation does not make an unsupported source language safe, and a supported source does not validate an unsupported/undeclared translation language. These cases retain both texts but force explicit manual handling with an open provider gap.
- The Business demo now presents the supplied customer/stakeholder context, why-now assumptions, each agent's proposed value and the illustrative 18-FTE assumptions in EN/FI/SV. Its three headline targets are explicitly unvalidated, human approval is a requirement rather than a measured 100% outcome, and the available scenario count comes from the catalog. Three localized component regressions and 18 collapsed/expanded browser layouts passed without page-level overflow.
- An actual Azure Entra-authenticated synthetic audio test used continuous English-to-Finnish translation: **five provisional events, three final translated turns, three source-linked facts and four durable local revisions**, with no dispatch approval. The existing deployed token broker supplied credentials in memory; the new pipeline ran locally. This is not representative language-quality or operational load evidence.
- The custom-domain translation test exposed and fixed a real SDK endpoint-discovery issue: preserve the resource root so SDK routing/redirect discovery can resolve the translation endpoint; do not invent a fixed private translation path.
- This source increment follows `8c016e1`; the feature-index issue records its published commit and verification. No new Azure deployment, operational authorization or external acceptance is claimed.
