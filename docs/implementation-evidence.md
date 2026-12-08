# Implementation Evidence

## Finnish 112 alignment report

### Research and design basis

- The [Emergency Response Centre Agency's call-handling guidance](https://112.fi/en/handling-emergency-calls)
  says that authorities can be alerted during the call, based on the initial
  information and relevant authorities' instructions. The POC's former
  close-before-decision sequence was therefore not a faithful general model.
- The [Ministry of the Interior](https://intermin.fi/en/emergency-response/emergency-response-centres)
  describes the six mainland centres' shared ERICA system. This repository has
  no approved ERICA interface or implementation contract.
- The [Agency's privacy information](https://112.fi/en/personal-data-and-gdpr)
  describes restricted emergency-system data and statutory handling. It does not
  authorize this POC to receive, retain or process real emergency data.
- [EENA's AI project](https://eena.org/press-releases/eenas-ai-special-project-report-ai-for-enhanced-public-safety-answering-point-services/)
  highlights data security and close PSAP collaboration. The [NIST AI RMF
  Measure playbook](https://airc.nist.gov/airmf-resources/playbook/measure/)
  calls for fit-for-purpose measures, representativeness and explicit limits.
  Neither source validates this implementation.
- [Azure Container Apps documentation](https://learn.microsoft.com/azure/container-apps/ingress-overview)
  distinguishes environment-internal app ingress from an internal VNet
  environment and notes that environment-level routes may expose internal apps.

### Adjustments in this increment

| Feedback | Implemented adjustment | Boundary |
|---|---|---|
| Dispatch may precede call end | An authorized **simulated role value** can decide a suitable synthetic response once POC evidence, location and resource checks pass; capture can continue. The server rejects an open-call decision if its observed audit-event marker is stale, and the workspace can refresh | No unit is alerted, and these checks are not a Finnish operational alerting algorithm |
| Later information changes the situation | Later speech, fact/location changes, manual notes and record edits open a human response-review gap; stale evidence acknowledgements fail, identical review retries are idempotent, and the prior decision remains visible | Human review does not execute or reassign a real response |
| Failures must not erase a decision | Provider failure preserves the earlier decision and opens a manual/provider gap | The POC has no operational telephony failover; its synthetic capture closure waits for pending evidence |
| Avoid feeding unvalidated outputs into operational decisions | Immutable synthetic shadow mode suppresses caller automation, protocol guidance, location verification, resource proposals, and simulated decision/edit endpoints | Evaluators can see outputs in the POC; no blinded or live operational integration exists |
| Measure against independent evidence | Append-only reviewer assessments support reference IDs, languages, findings, outcomes, missing recognized turns, idempotent retries and correction chains | References/reviewers/completeness are not verified; displayed counts describe selected reviewed findings only, not accuracy or recall |
| Limit accidental data exposure | Shadow pending transcript turns are memory-only; the server defaults to loopback; app ingress defaults to environment-internal with public demo ingress opt-in | Reload loses unsaved shadow turns; server persistence, opt-in audio, demonstration localStorage and supporting Azure resources remain. No authentication or approved private-network design exists |

### Review against the recommended path

1. **Synthetic POC — implemented and testable:** early simulated response and
   later evidence review, isolated shadow capture, independent-reference review
   mechanism and narrower demo ingress. All content must remain synthetic.
2. **Authority engagement and architecture — not enabled:** agree ERICA ownership,
   supported read-only interfaces, security zones, legal roles, escalation,
   accessibility and data governance with the responsible authorities. Design a
   separate sidecar that cannot delay or control call answering, routing,
   alerting or closure, with bounded queues and independently tested fallback.
3. **Evaluation and bounded live-data shadow — not enabled:** establish a
   representative independently adjudicated reference corpus, complete
   denominators, critical-meaning error taxonomy, language-specific results,
   confidence intervals, missing-output coverage, latency/load budgets and
   operator/human-factors studies. Only an authorized, privacy-approved environment
   could consider real data, with outputs isolated from decisions.
4. **Controlled operational pilot and production — not enabled:** require
   authenticated users and privileges, approved protocols and authoritative
   adapters, DPIA and processor/retention decisions, private networking, resilience
   and restore exercises, clinical/language/fairness evidence, monitoring,
   applicable conformity assessment and explicit accountable sign-offs.

**Conclusion:** these changes make the synthetic POC a better basis for
evaluation, but it is not part of Finland's 112 system and is not ready for a
live-data pilot, operational decision support or production. Passing the POC
tests does not meet the external release gates.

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

## Original scored evaluation suite

The scored evaluation remains limited to the 14 original cases below. One hundred longer, derived synthetic examples have been added to the scenario library, but are not scored or counted as validation results.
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

## Expanded synthetic examples

The scenario catalog exposes 1,020 examples: the original 14, 1,000 additional multi-turn cases derived from ten existing scenarios, four hand-written Polish calls and two road-accident calls, one in English and one in Ukrainian (both described after this section). This multiplies the earlier expanded sample count by ten within each language: Finnish (300), Swedish (200), English (200), Russian (100), Arabic (100), and Sámi (100). Each case contains 20 transcript lines across ten stages and combines the seed call with two distinct issue profiles plus interacting witness disagreement, unstable connection, repeated readback, correction, and uncertainty. Unconfirmed details remain explicitly unconfirmed or conflicting; each case ends in manual review and carries no resource recommendation or operational dispatch decision.

The expanded cases are exploratory fixtures, not independently authored or validated evidence. The new non-English text and English translations are unvalidated drafts—including the Sámi-labeled text—and require qualified language review; language inclusion is not a claim of parity, dialect correctness, or operational support. The `/api/evaluation` report intentionally continues to evaluate only the original 14 so adding examples cannot inflate, dilute, or imply validated performance. The operations library can be searched by case ID, title, language, and tags. These scenarios remain synthetic and do not provide clinical guidance or establish operational suitability for Finland's 112 system.

## Polish calls

Four further calls are spoken in Polish (by the caller and, where the script has one, the operator or the automated service), so that the 112 operator workstation can be shown to a Polish-speaking audience: chest pain with an address the recogniser writes without its umlaut (*Hemeenkatu*, restored by the address agent to *Hämeenkatu*), a railway station that exists in two towns, a flat number the caller corrects (*mieszkanie 8*, then *18*), and a pharmacy request in which a friend has collapsed. Each is written over the call it mirrors (`src/server/data/polish-scenarios.ts`), so it inherits that call's protocol questions, units, gates and safety events; only the words, people and places are new. The callers are Polish speakers in Finland, so the addresses are Finnish. They are part of the library and of the shift's queue, are replayed by the AI-assurance evaluation suite with every other scenario (the human gate, the audit trail and the escalation hold for all four), and are **not** part of the scored 14-case evaluation suite. The Polish text is unvalidated: it was drafted for demonstration and needs review by native speakers and emergency-service professionals before it is shown as anything more than that.

The Polish interface (`src/client/messages-pl/`) translates the same catalogue as the Finnish and Swedish, and `i18n.test.ts` fails on a missing, empty or stale entry or a changed placeholder. Live speech accepts Polish (`pl-PL`): the bounded fact extraction, negation and question rules, the rules that pause the assistant for a caller's doubt or request for a person, the lost-property script and its acknowledgement have Polish counterparts, and a Polish line whose translation cannot be verified is still sent to a person.

## Road-accident calls

Two further calls report a road accident, so that the workstation can be shown with a crash that has a hazard at the scene: an English caller on the Kehä III ring road in Vantaa (an unresponsive driver, a girl trapped in the other car, a smell of petrol) and a Ukrainian witness in Helsinki (a car has hit a cyclist, who lies in the road). The Ukrainian call is translated live, as the Polish calls are: operator and caller speak Ukrainian, and every line carries its English reading. Both are written from one skeleton (`src/server/data/accident-scenarios.ts`), so they put the same road-accident protocol questions (location, scene hazards, casualty), hold the dispatch gate in the words of the chest-pain call and end in the same kind of proposal: a recommended ambulance (MED-402, MED-214) with a second unit listed beside it (FIRE-602, POL-500), which only a person can turn into a simulated alert. They are part of the library and of the shift's queue (as voice calls), are replayed by the AI-assurance evaluation suite with every other scenario (the human gate and the audit trail hold for both), and are **not** part of the scored 14-case evaluation suite. The Ukrainian text and the Finnish, Swedish and Polish readings of both calls are unvalidated drafts that need review by native speakers and emergency-service professionals.

## Starting the stopped database from the application

The tenant's nightly stop takes the PostgreSQL server down while the application keeps running. The application now says so on the launcher, the guided demo and the workstation's status bar, and starts the server when asked (`POST /api/database/start`, `GET /api/database`, `src/server/database-control.ts`, `src/client/database/`). The server asks Azure Resource Manager to start the one server `DATABASE_SERVER_ID` names, with the application's managed identity; the workstation asks about the database only while its own health check reports storage down.

What is verified: the control module against a fake Resource Manager (the URL and bearer token it sends, the state reading and its cache, the one-minute cool-down, one start for simultaneous requests, a refused start not counting as one, 401/403 as *not permitted* and everything else as *unreachable*, no token, subscription or Azure message in an error or a log line, and a `DATABASE_SERVER_ID` that is not exactly one server refused); the routes (415 for anything but JSON, 501 without a server, 403/409/502 for what went wrong, 429 after six requests a minute from one visitor and not for another behind the proxy, junk requests not spending that limit, the `administrator` role and a sign-in when `AUTH_REQUIRE=true`, and nothing in a request choosing the server); the hook, the notice and the status bar, in English, Finnish, Swedish and Polish; and a browser run of the built application against a database that stays down until the fake control starts it (banner, progress, reconnecting, ready, one start sent, keyboard focus handed to the main region).

What is not: the call to the real Resource Manager. It needs the one-time grant (`scripts/ci/grant-database-start.sh`, which the pipeline's identity cannot make) and has not been run against the subscription from here; until it has, the application answers *not permitted* and the Start database workflow remains the way to start the server.

## Traceability

| POC requirement | Implementation surface |
|---|---|
| Live transcription and translation | Continuous Speech/Translation recognizers, refreshing credentials, provisional versus final events, and saved-call ingestion; scenario replay remains separate |
| Structured facts | Fact cards with confidence, status, and source line |
| Protocol guidance | Validated owner-supplied catalog, confirmed-fact selection, version/citation/source/approval metadata, and explicit missing/conflicting evidence |
| Location verification | Candidate list and dispatch prerequisite |
| Dispatch proposal | Ranked simulated resources |
| Human decision | Server-side simulated-role/approval checks; live synthetic capture can continue after an early decision, with stale-protected review of later evidence |
| Incident draft | Extractive live draft, editable fields, source references, uncertainty acknowledgement and separate version-checked approval |
| Non-urgent automation | Eligible and hidden-emergency scenarios |
| Orchestration | Typed session state and bounded transitions |
| Auditability | Timestamped actor, action, detail, level, and evidence events |
| Durable conversations | PostgreSQL session snapshots and separately appended audit events in one transaction |
| Recovery and export | Saved-call list/resume UI, paginated session API, versioned JSON export, and database-reopen tests |
| Synthetic recordings | Separately consented server-gated metadata/chunks, idempotent sequence checks, ownership isolation, reopen durability, audio download and export metadata |
| Browser continuity | Stable-ID ordered persistent demonstration outbox and operator-note drafts; memory-only shadow pending turns; explicit bounded/storage failures; pending audio remains memory-only |
| Synthetic shadow evidence | Immutable review-only mode, reference-linked selected findings, missing-turn reviews, append-only corrections and explicit limitations |
| Gap loop and timing | Saved assess/act/check/adjust state, explicit closed-call human reassessment, actual processing and roundtrip samples, optional processing budget |
| Interface localization | Finnish, Finland-Swedish and English controls on all six views; persisted UI preference; locale-aware presentation; original clinical/audit evidence preserved |
| Live Speech authentication | Resource-scoped Microsoft Entra tokens via managed identity in Azure; custom endpoint and SDK token credential; key-based local development remains explicit and separate |
| Manual fallback | Operator toggle and timeout scenario |
| Transcription recovery | Repeat, interpreter, alternative text, and audited manual-note actions |
| Evaluation | Evidence ledger: replayed policy gates and an extraction benchmark (measured), call-timeline model (modelled, P10–P90), published Finnish 112 anchors, and pilot-only questions, each with a provenance badge |
| Executive reporting | Published 2025 actuals against steering targets, modelled operator time returned (hours, FTE, gross euros, share of the 2029 productivity need), replay-measured safety and the list of what the pilot must measure; no per-centre or per-pathway tables because the Agency does not publish them |
| Human role simulation | Twelve selectable personas with role-specific workspaces and authority |
| AI actor simulation | Seven observable bounded actors with inputs, outputs, and explicit limits |
| Business animation | Guided demo powered by the same API |
| Azure deployment | Container and Bicep infrastructure |

## Evidence limitations

- Scenario speech/translation are deterministic fixtures. Continuous FI/SV/EN/PL Azure Speech output now enters a separate live synthetic session, without copying scenario transcripts/facts or claiming operational telephony. The one-phrase laboratory panel remains separate.
- Speaker attribution is manually selected, not provider diarization. Missing recognition confidence becomes zero/manual review. Runtime extraction is bounded multilingual pattern matching and extractive drafting, not a clinically validated general-language model.
- Declared translation target language, source text, assertion and correction history are preserved. Bounded negation/question rules distinguish present/absent/uncertain suggestions and conflicting translations; they do not establish clinical meaning preservation. Human review must resolve uncertain text/assertions and cannot confirm an outdated source.
- Metrics demonstrate the evaluation mechanism and value hypothesis, not statistically valid operational outcomes.
- All language categories remain limited evidence. FI/SV/EN/PL provider integration and UI localization do not establish parity, critical-meaning preservation, or six-language operational support. Polish is not among the languages the extraction benchmark, the language-identification set or the evaluation suite cover.
- Session state, revisions, and audit events persist in PostgreSQL. Optional synthetic recording chunks and metadata are linked to final turns; export includes metadata, not embedded audio. Database-reopen tests include recording evidence.
- Plaintext demonstration browser queues/drafts and memory-only shadow pending turns/audio are explicitly not operational offline resilience or secure recording integrity. No approved latency SLA or representative six-centre concurrency test is claimed.
- Application-level audit append checks are not WORM storage or non-repudiation. Synthetic sessions can be explicitly deleted; no statutory retention schedule or production backup/recovery validation is claimed.
- API role values are client supplied; no application authentication or verified reviewer identity is implemented. Enterprise identity and authorization are pilot requirements.
- Logs demonstrate traceability but are not yet configured as legally admissible evidence records.
- Interface translations are demonstration terminology, not qualified clinical translations. UI language does not establish speech/translation quality or language fairness. See the [UI realism assessment](./ui-realism-assessment.md) for public-source comparisons and remaining operational-workspace gaps.

## Implementation-loop acceptance position

| Features | Verified implementation increment | Still required for full scope acceptance |
|---|---|---|
| F01-F03 | Continuous actual provider events, working-language translation, saved source-linked facts/drafts, corrections and safe confidence handling | Representative audio/language/clinical quality and telephony validation; extraction is intentionally bounded |
| F04-F07 | Configurable catalog mechanism, explicit location confirmation, exact bounded demo script and escalation | Approved protocol/script content, authoritative geospatial evidence, qualified safety review |
| F08-F11 | Shared eligibility, reasoned rejection/alternatives, early simulated dispatch, later-evidence review and independent record approval | Real resource adapters, authenticated operational identities, operator acceptance |
| F12-F14 | Actual timing samples, configured overrun fallback, optional durable recording linkage, and human gap closure | Approved multi-stage budgets/load evidence, operational recording integrity/access/retention |
| F15-F19 | Explicit synthetic-only runtime boundary, isolated shadow review, narrower demo ingress and documented unapproved release stages | Legal/conformity/privacy/security/fairness/resilience owner evidence and approvals |
| F20-F21 | Actionable conflicts, evidence, editable suggestions, challenge/rejection and review controls | Representative uncertainty tests, training and automation-bias/human-factors studies |
| F22-F24 | Provenance-tagged value arithmetic: modelled ranges reconcile hours, FTE and euros from one chain, business targets stay unvalidated and VH-1/3/5 read "pilot will measure" | Reviewed comparable outcome measurements, denominator, correction burden and safety evidence |
| F25-F27 | Explicit capacity assumptions, executable demo flow, current data-flow boundaries and POC-versus-operational distinctions | Sponsor/audience/timing confirmation, rehearsal and accountable acceptance |

No feature is declared operationally accepted merely because a POC implementation increment is complete. GitHub comments identify source publication, verification and remaining dependencies separately from deployment.

## Verification of the Finnish 112 alignment increment

- The complete suite passed: **313 tests across 27 files**. Type checking,
  production build and `git diff --check` passed. The build reported dependency
  annotation and large-chunk warnings; it completed successfully.
- Browser checks exercised a synthetic shadow review with an unrecognized turn
  and a correction, plus early response approval, later record-edit review and
  stale-decision rejection followed by refresh and approval. The shadow review
  layout had no page-level horizontal overflow at 375, 768 and 1440 pixels in
  English, Finnish and Swedish. Finnish/Swedish review-outcome labels were
  checked separately.
- A local server restart retained both shadow review revisions and the earlier
  simulated response/review. The development proxy reached the loopback-bound
  API. Bicep compiled without diagnostics; the compiled ingress expression is
  external only when `PUBLIC_DEMO_INGRESS` is explicitly `true`.
- No Azure deployment or real Speech/telephony test was performed for this
  increment. The Docker daemon was unavailable, so the container image/runtime
  was not tested. No external authority approval, live-data evaluation or
  operational performance claim follows from these checks.

## Verification of the implementation batch

- TypeScript checks, **245 tests across 20 files**, production build, and whitespace validation passed on 20 October 2026.
- Browser regression of the initial workflow batch covered **54 view/language/width combinations plus nine populated record-review layouts**, without page-level horizontal overflow. Keyboard-driven dispatch/record correction/uncertainty acknowledgement/independent acceptance and provider-failure closure were exercised.
- Additional regressions cover FI/SV/EN denied findings, questions, abnormal breathing, translation disagreement/target provenance, earlier emergency context, localized script responses, assertion-aware protocol selection, stale-source API/UI review, and exact 2,000-character manual-note acceptance versus 2,001-character rejection.
- Script version 1.3 additionally rejects entry after earlier unclassified caller/operator content and requires independent original/declared-translation matches for both intent and acknowledgement. An unacknowledged script remains an open gap; escalation/provider failure invalidates its automatic non-urgent classification and restores incident/location gaps. Domain and durable API regressions cover these transitions.
- A supported translation does not make an unsupported source language safe, and a supported source does not validate an unsupported/undeclared translation language. These cases retain both texts but force explicit manual handling with an open provider gap.
- The Business demo now presents the supplied customer/stakeholder context, why-now assumptions, each agent's proposed value and the illustrative 18-FTE assumptions in EN/FI/SV. Its three headline targets are explicitly unvalidated, human approval is a requirement rather than a measured 100% outcome, and the available scenario count comes from the catalog. Three localized component regressions and 18 collapsed/expanded browser layouts passed without page-level overflow.
- The scenario catalog now contains 1,000 additional derived multi-turn examples (1,014 total), ten times the earlier count in each language. Focused tests verify unique IDs and transcripts, six-language distribution, 20 transcript lines and ten stages per added case, source-linked facts, human-review endings, API exposure, search filtering, localization, and preservation of the 14-case scored evaluation suite. Final verification passed: 320 tests across 28 files, TypeScript checks, production build, and `git diff --check`. The build retains existing dependency annotation and large-chunk warnings.
- An actual Azure Entra-authenticated synthetic audio test used continuous English-to-Finnish translation: **five provisional events, three final translated turns, three source-linked facts and four durable local revisions**, with no dispatch approval. The existing deployed token broker supplied credentials in memory; the new pipeline ran locally. This is not representative language-quality or operational load evidence.
- The custom-domain translation test exposed and fixed a real SDK endpoint-discovery issue: preserve the resource root so SDK routing/redirect discovery can resolve the translation endpoint; do not invent a fixed private translation path.
- This source increment follows `8c016e1`; the feature-index issue records its published commit and verification. No new Azure deployment, operational authorization or external acceptance is claimed.

## Ministry showcase increment

An independent review of the demos against the Ministry of the Interior's purpose (showing what AI can do for Finland's 112 service) found that the product showed restraint rather than capability, and that several headline numbers were fixtures presented as results. This increment replaces those numbers and adds the demonstrations the review called for.

**Numbers and provenance**

- Every figure on the showcase, Evaluation and Executive pages carries one of five provenance tags: MEASURED, MODELLED, PUBLISHED, TARGET or PILOT WILL MEASURE. `src/shared/ministry/core/baseline.ts` holds the cited published figures (performance agreement 2026–29, 2025 accounts, 2027 budget proposal, statistics releases); labs import them instead of retyping facts.
- The per-scenario fixture KPIs (`ScenarioMetrics`: handling seconds, F1, protocol accuracy, cost) were removed. The evaluation is an evidence ledger of replayed policy gates, an extraction benchmark on an assumed speech-error channel, modelled call-timeline results, published anchors and pilot-only questions.
- The executive view replaced the generated 30-day, per-centre and per-pathway tables (not published by the Agency) with published 2025 actuals, the modelled operator time returned (hours, FTE, gross euros, share of the 2029 productivity need, share of the 5,330 to 6,100 notifications-per-duty-FTE gap) with P10–P90 ranges, a cross-check from the surge twin, replay-measured safety and the pilot's measurement list.
- Defects fixed: invented protocol identifiers renamed to `SYNTHETIC-DEMO-…`; the Swedish scenario no longer reuses the Finnish chest-pain steps; oversized offline-map icons; the unstyled live-speech panel; the hero scrubber could skip the human-approval gate (found in review, now covered by a test); a benchmark that never finished under React Strict Mode (regression test added).

**New demonstrations** (ten story chapters, five deep dives; see the README): the same call handled twice with a gate at the human decision, an interpreter bridge with language identification and routing, the extraction benchmark and a break-it lab, a trust cockpit with a planted-error automation-bias challenge and autonomy ceilings, a pull-the-plug resilience lab on real circuit breakers, a calibrated six-centre surge twin, an AI Act evidence pack generated from the running system, the 2027 pilot design, a QA copilot, address resolution against handset position, a traced agent pipeline with an injection guard, non-urgent classification with false containment first, and eCall/text/device/real-time-text channels.

**Honest limits carried into the product:** call-timeline durations and the surge-twin parameters are assumptions the pilot must replace; the benchmark channel is assumed, so it tests extraction and read-back logic rather than Azure recognition; every evaluation set was written by the engineers who wrote the logic and shows the cases they thought of; call scripts and translations are not validated by native speakers; Northern Sámi has no Azure speech or translation support, so no accuracy is shown for it; classification of each capability under Annex III 5(d) is left to counsel.

**Verification:** `npm run typecheck`, `npm test` (109 files, 1,546 tests passed, 10 skipped live-service tests) and `npm run build` pass. Every chapter and deep-dive lab was opened in a Chromium browser against the development server (React Strict Mode) without page or console errors, checked at 390, 820 and 1,440 px without page-level horizontal overflow, and the benchmark, hero, interpreter, trust, resilience and evidence-pack flows were driven end to end. A code review of the core model, reports and hero found five issues, all fixed in this increment. No new Azure deployment, operational authorization or external acceptance is claimed.
