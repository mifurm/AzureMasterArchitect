# POC Assurance Register

## Safety controls

| Control | Implementation | Test evidence | Status |
|---|---|---|---|
| Human simulated response | Client-supplied operator/dispatcher/supervisor role value, verified location, eligible unit, explicit approval; an open synthetic capture can continue after approval. Open-call decisions require the latest observed audit-event ID | Domain, API and workspace decision/stale-refresh tests | POC only; roles are not authenticated and no unit is alerted |
| Later response evidence | New speech, fact/location changes, manual notes or record edits after approval open a response-review gap; a stale source acknowledgement fails and an identical retry is idempotent | Live API and review-panel tests | Implemented for synthetic decisions; no real response reassignment |
| Synthetic shadow isolation | Immutable session mode suppresses caller automation, resource proposals, protocol guidance and decision/edit endpoints | Live API and workspace isolation tests | POC evaluator can see outputs; not blinded or connected to ERICA |
| Shadow evidence review | Synthetic reference ID/language, optional recognized turn, finding and outcome; append-only corrections and idempotent retries | API and review-panel tests, including unrecognized turns | Counts cover selected findings only; reviewer identity, reference completeness and correctness are unverified |
| Non-urgent containment | Exact language-specific original/translation matches; earlier unclassified content blocks entry; out-of-script content and failures invalidate the automatic disposition and restore review gaps | Scenario, live-domain and durable API regression tests | Implemented for bounded synthetic scripts; clinical safety validation absent |
| Manual fallback | Assistance can be paused without losing the transcript or call state | Manual-mode domain test | Implemented |
| Prompt authority isolation | Caller speech is data and cannot alter policy | Prompt-injection scenario | Implemented |
| Location certainty | Simulated approval requires a verified location; synthetic candidate units may still be displayed | Ambiguous-location test | POC only |
| Resource eligibility | Capability and availability exclusions are enforced in both ranking and server approval; alternatives require a reason | Domain and integrated API safety tests | Implemented for synthetic resources |
| Grounding | Owner-supplied versioned catalog, confirmed-fact selection, citations, conflict suppression; no approved corpus shipped | Catalog, source linkage, conflict and startup tests | Mechanism implemented; clinical approval blocked |
| Uncertainty | Confidence and conflict states are visible | Noisy-audio and correction scenarios | Implemented |
| POC persistence | Session state and appended audit events commit atomically in PostgreSQL | Store rollback, concurrent-update, database-reopen, and API recovery/export tests | Implemented for synthetic sessions |
| Independent record review | Edits invalidate review; stale revisions fail; unresolved fields require acknowledgements and note; dispatch does not approve the record | Domain, API, and record-editor tests | Implemented for simulated roles |
| Measured fallback | Actual processing samples and optional configured budget; provider/outbox failures preserve evidence and explicit manual review | Live pipeline, continuous capture, outbox, and API tests | Implemented locally; approved budgets/load evidence absent |
| Recording linkage | Opt-in synthetic chunks link to source turns; incomplete recordings remain explicit | Storage durability, ownership, retry, audio/export, and capture tests | POC only; immutable/access-controlled retention absent |
| Synthetic-only boundary | Live creation requires explicit synthetic-only declaration; other configured data modes fail startup | API consent and startup rejection tests | Runtime guard, not proof of lawful use |
| Demo ingress | Server defaults to loopback; Container App ingress defaults to environment-internal with public demo ingress opt-in | Bicep compile and local startup checks | No client authentication by default; public network settings remain on supporting services; not a private-network design |
| Application authentication (opt-in) | `AUTH_REQUIRE=true` requires a bearer token (OIDC/Entra ID JWKS verification or a separate dev-only HMAC token) and enforces that the request's claimed role matches the authenticated identity's granted roles | `auth.test.ts`, end-to-end role-mismatch/role-match tests in `app-hardening.test.ts` | Disabled by default (preserves the existing simulated-role trust model); no enterprise provisioning, MFA, or session revocation |
| Audit tamper evidence | SHA-256 hash chain over each session's audit events, recomputed and compared on demand via `verifyIntegrity()`/`GET /api/sessions/:id/audit/verify` | `audit-integrity.test.ts`; direct-database tamper-detection tests in `session-store.test.ts` and `documentdb-store.test.ts` | Detects tampering; not WORM storage or legal non-repudiation evidence |
| Dependency resilience | Circuit breaker + timeout + bounded retry wraps Azure Speech/Maps/Local Foundry calls; failed-fast state and per-dependency status exposed on `/api/health` | `resilience.test.ts`; end-to-end outage simulation in `chaos.test.ts` | Protects the server from one failing dependency cascading; does not implement multi-endpoint/multi-region provider failover |
| Database outage tolerance | An unreachable external database no longer stops the server: it starts, retries with capped back-off, answers every save/read of a call with `503` + `Retry-After` (never accepting a write without durable storage, never falling back to embedded storage) and reconnects without a restart; container probes use the dependency-free `/api/health/live`, the deep `/api/health` reports `degraded`; a definite start-up error such as a wrong password still fails fast | `resilient-store.test.ts`, `degraded-mode.test.ts`; verified end to end against a real PostgreSQL server that was stopped and restarted | Keeps the web client, showcase and non-persistent APIs available; saved-call features stay unavailable until the database returns; no buffering of writes (see the opt-in offline outbox) |
| Secure delivery pipeline | Pull requests and deployments pass secret scanning of the whole history, SAST, dependency and image vulnerability scanning, Dockerfile, Bicep (PSRule for Azure) and workflow audits; the image is built, booted, smoke-tested and scanned before it is pushed, by a job that holds no cloud credentials; Azure is reached with OpenID Connect only, with a role-assignment delegation limited to the roles the template creates; a failed release is rolled back to the previous image | Each gate was shown to fail on a seeded defect (old image: 10 fixable HIGH CVEs and 180 signed package-feed URLs in npm logs; removed accepted risk; unreachable host); live release rehearsals; `docs/cicd.md` | Gates and the accepted infrastructure risks are in `docs/cicd.md`; main cannot be branch-protected on this GitHub plan, so deployment is gated after a push rather than before a merge |
| API request hardening | Security headers (`helmet`, CSP/COEP intentionally left to the operator), per-client rate limiting (`/api/health` exempt), existing body-size limits | `app-hardening.test.ts` | CSP/COEP are not yet tuned for production; rate-limit defaults are generous placeholders |
| Bounded live-call admission control | A concurrency- and queue-length-bounded admission gate in front of live-transcript-turn processing returns `503` under overload instead of unbounded queuing | `queue.test.ts`; backpressure integration test in `app-hardening.test.ts` | In-process only; no cross-instance/cross-process broker |
| Centre-local offline outbox (opt-in) | `OFFLINE_OUTBOX_DIR` buffers session `create`/`delete` to a local durable file when the store is unreachable and replays it on reconnect; `update()` fails fast to manual fallback instead of being buffered | `offline-outbox.test.ts` | Covers only fully serializable operations; arbitrary session mutations are not buffered |
| Operational incident tracking (opt-in use) | Classifies security/privacy/AI-safety/availability incidents with Cybersecurity Act 124/2025 (NIS2)-style 24h/72h/1-month milestone timers | `operational-incidents.test.ts`; API tests in `app-hardening.test.ts` | In-memory only; does not survive a restart; not a legal significance determination |
| Evidence provenance | Evaluation and executive pages tag every figure as measured, modelled, published, target or pilot-will-measure; the retired per-scenario fixture KPIs (handling seconds, F1, cost) no longer exist; Northern Sámi shows no accuracy because Azure offers no Sámi speech or translation | `evaluation.test.ts`, `reporting.test.ts`, `ministry-reports.test.tsx`, `app.test.ts` | Implemented; modelled values stay expectations until a pilot measures them |
| Human-oversight canary and autonomy ceilings | A planted-error review challenge measures automation bias on the person taking it (Wilson intervals, small-sample caveats); task autonomy is capped by policy, supervisor-only ceilings, instant logged take-back and automatic demotion on a breached metric | `src/shared/ministry/trust/*.test.ts`, `TrustCockpitLab.test.tsx` | Design control demonstrated on synthetic data; its effect on real operators is not measured |
| Pull-the-plug resilience demonstration | Real circuit breakers, timeouts and failover wrap simulated model endpoints; the operational plane (telephony, ERICA, dispatch) never depends on the AI plane; transfers list context replication had not delivered | `src/server/ministry/resilience/*.test.ts`, `src/shared/ministry/resilience/*.test.ts`, `PullThePlugLab.test.tsx` | Demonstration of the design; it does not measure ERICA or replace a tested failover drill |
| Agent boundary and injection guard | Caller speech is untrusted data; a pattern guard neutralises instruction-like text and logs it; the agent catalogue contains no tool that can dispatch, close an incident or contact a caller; every step is traced | `src/shared/ministry/agents/guard.test.ts`, `orchestrator.test.ts`, `agents.test.tsx` | The guard is a speed bump (paraphrase and obfuscation evade it); safety comes from the missing tool and the human gate |
| Non-urgent false containment | Any emergency indicator overrides containment; a two-strike rule hands unclear dialogues to a human; eCall and 112 text are recommend-only; false containment is reported first with its confidence bound | `src/shared/ministry/channels/*.test.ts`, `channels.test.tsx` | Synthetic evaluation set written by the same engineers; zero of N is not proof of zero |

## Privacy and data protection

- The POC uses synthetic names, phone numbers, locations, incidents, and response units.
- No real emergency-call audio or personal data is required.
- Azure Speech receives optional synthetic microphone content. Continuous-call final transcripts/translations are saved with the call; the separate one-phrase test is not. Synthetic recording is disabled by default and requires server enablement plus separate consent.
- Optional recording bytes are held in PostgreSQL; pending audio is memory-only and can be lost on reload. Demonstration-mode transcript outboxes/operator-note drafts use plaintext browser storage. Pending shadow transcript turns are memory-only and are lost on reload; saved sessions/reviews remain on the server. These are not encrypted offline evidence or operational continuity.
- Scenario transcripts, manual notes, incident records, decisions, and audit events are persisted. Saved history/export has no enterprise identity or per-user isolation; never enter real caller data.
- Synthetic sessions have no automatic expiry; explicit API deletion removes the session and its events. A statutory retention/hold/deletion policy is not yet implemented.
- The application must remain in synthetic-only mode until separate legal, privacy, and security approval.
- A live pilot requires an approved retention schedule, data-subject analysis, data processor terms, and a full DPIA.

## Threat model summary

| Threat | POC control | Remaining pilot work |
|---|---|---|
| Caller prompt injection | No caller-controlled tool authority; server policy gates | Model red teaming with real provider adapters |
| Unauthorized dispatch | Server-side checks of client-supplied simulated roles and prerequisites; no live endpoint; opt-in `AUTH_REQUIRE` binds the claimed role to an authenticated identity | Enterprise workforce identity provisioning, MFA, session revocation, privileged access monitoring |
| Sensitive-data leakage | Synthetic-only dataset | Private endpoints, DLP, retention, provider terms |
| Tampered recommendations | Version/evidence fields, transactional snapshots, append-only application checks, and a verifiable SHA-256 audit hash chain | Signed evidence, database-level privilege separation and immutable (WORM) storage |
| Replay or forged approval | Server-owned sessions | Strong identity, anti-replay tokens, durable event IDs |
| Service failure | Manual mode, timeout scenario, database-reopen recovery of stored sessions, a circuit breaker around AI dependencies, a bounded live-turn admission queue, and an opt-in centre-local create/delete offline outbox | Multi-zone/multi-region design, full offline fallback for arbitrary mutations, and operational restore exercises |
| Supply-chain compromise | Lock file, container build, `npm audit fix` applied to known advisories | CI signing, SBOM, vulnerability gates |

## Governance position

The POC is an evidence-building system, not a conformity claim. Before operational use, the owner must complete legal classification, risk management, data governance, technical documentation, logging, human-oversight design, accuracy and robustness validation, post-market monitoring planning, and all applicable Finnish and EU approvals.

## Acceptance blockers

| Release stage | Required position |
|---|---|
| Synthetic POC | Current implementation/testing stage. No real caller data, operational telephony, dispatch execution or certification claim. |
| Live-data pilot | Not enabled. Requires qualified lawful-basis/DPIA/processor/retention decisions, authenticated access, approved hosting/security and explicit bounded pilot consent/scope. No operational emergency disposition. |
| Controlled operational pilot | Not enabled. Also requires approved protocols/scripts, authoritative integrations, reviewed language/clinical performance and fairness, approved latency/load thresholds, human-factors training, resilience/restore evidence and accountable release sign-offs. |
| Production | Not enabled. Requires applicable conformity/operational approvals, sustained monitoring/change control and independently verified security/resilience/evidence controls. Human statutory/clinical responsibility and dispatch authority remain non-negotiable. |

No approved clinical corpus, latency/fairness policy, representative operator study, authoritative location/resource integration, enterprise operator identity, statutory retention decision, independent security sign-off, conformity assessment, or centre-local resilience approval was supplied for the implementation loop. Synthetic POC work may be verified; these external obligations cannot be replaced by passing unit tests or self-declared catalog metadata.

The future sidecar must not control or block call answering, routing, alerting or
closure. The synthetic capture in this repository waits for pending evidence before
its own closure and has no independent operational telephony/failover path.
Shadow review counts are not a validated performance denominator or a real-world
pilot. See the [implementation report](./implementation-evidence.md#finnish-112-alignment-report)
for the staged approach and source material.

The runtime does not offer an operational mode. The existing synthetic Azure demo is not authorization for real emergency data, and the current implementation batch must be reviewed/published/deployed separately before its presence in Azure is claimed.
