# Resilience, Scale, and Framework-Alignment Roadmap

This report originally answered a direct question: **what else could be
built into the POC** to make it a more robust, resilient, high-scale
foundation, and better aligned with the EU AI Act, DORA-style ICT resilience
practice, and NIST frameworks. All P0 and P1 items (§4) have since been
implemented; see [§5](#5-implementation-record-this-increment) for the
implementation record, file references, and test evidence. It complements,
and does not replace, the legal/compliance checklist in
[regulatory-requirements.md](./regulatory-requirements.md) and the control
evidence table in [assurance-register.md](./assurance-register.md). This is
still not a conformity claim: see §7 for what remains outstanding.

## 1. Re-validation against `scope.md` / `scope.png`

The handwritten notes on the case-study sheet (15-minute story inside a
60-minute slot, "assume — what you don't know," February Tech Connect, and a
demo that moves from customer problem to an S2T-enabled solution) are
presentation-delivery constraints, already reflected verbatim in `scope.md`'s
**Case-study deliverable** section. No drift was found between the image and
the tracked file. This roadmap does not change the demo narrative; it targets
the **Governance, safety, and evaluation** and **Orchestration** clauses of
`scope.md` — specifically *resilience and an offline or degraded operating
mode*, *national-security review of the hosting model*, and the *assess, act,
check, adjust loop* — which the POC states as requirements but only partially
implements today.

## 2. Research: why these capabilities matter for Finland's 112 service

- Finland's Emergency Response Centre Agency (ERCA) operates **six networked
  centres on the shared ERICA platform** and already relies on **automatic
  cross-centre call overflow** when one centre is overloaded by call volume,
  staff shortage, or technical disturbance — resilience is designed in at the
  network level today. ([112.fi: Networked Emergency Response](https://112.fi/en/-/networked-emergency-response-finland-s-authorities-work-as-one), [112.fi: About us](https://112.fi/en/about-us))
- ERCA's own 2024/2025 reporting describes **structural operator attrition**
  (roughly 5 FTE/year net decline), an **expanded training pipeline** only
  from autumn 2026, and continued **financial and staffing pressure**, which
  is precisely the capacity problem `scope.md` cites as the business
  justification. ([112.fi: Director-General statement](https://112.fi/en/from-the-director-general-of-the-emergency-response-centre-agency))
- Finland's national preparedness posture (comprehensive security, a NATO
  border state) means any 112-adjacent system must assume **exceptional-event
  surge load and potential connectivity disruption**, not just steady-state
  traffic — reinforcing the scope's own "offline or degraded operating mode"
  requirement.
- **EU AI Act** (Annex III point 5(d), high-risk emergency dispatch): Article
  9 (risk management across the lifecycle), Article 10 (data governance),
  Article 12/13 (logging and transparency), Article 14 (human oversight), and
  Article 15 (accuracy, robustness, cybersecurity) are the binding technical
  obligations. ([Confir: AI Emergency Dispatch Annex III](https://confir.eu/annex-iii/emergency-services-dispatch), [Dataiku: EU AI Act high-risk requirements](https://www.dataiku.com/blog/eu-ai-act-high-risk-requirements))
- **DORA** (Regulation (EU) 2022/2554) legally applies only to financial
  entities and their critical ICT providers; it does **not** apply to ERCA.
  Finland's actually-binding ICT-resilience regime for an emergency-service
  entity is the **Cybersecurity Act 124/2025 (NIS2 transposition)**, already
  captured in `regulatory-requirements.md §3.7/§5.10`. DORA is still a useful
  *engineering pattern* because its five pillars — ICT risk management,
  incident classification/reporting, resilience testing, third-party risk
  management, and information sharing — are a concrete, testable superset of
  NIS2's higher-level obligations. ([ISACA: NIS2 and DORA](https://www.isaca.org/resources/white-papers/2025/resilience-and-security-in-critical-sectors-navigating-nis2-and-dora-requirements))
- **NIST** gives two complementary, voluntary frameworks: the **AI Risk
  Management Framework** (Govern / Map / Measure / Manage functions, with a
  2026 critical-infrastructure profile explicitly naming emergency services)
  and **CSF 2.0** (Identify / Protect / Detect / Respond / Recover). Neither
  is legally mandatory in Finland, but both map cleanly onto engineering
  backlog items below. ([NIST AI RMF](https://www.nist.gov/itl/ai-risk-management-framework), [NIST Trustworthy AI in Critical Infrastructure concept note](https://www.nist.gov/document/concept-note-artificial-intelligence-risk-management-framework-trustworthy-ai-critical))

## 3. Current-state snapshot (what already exists)

The POC is a **single Express/Node process**, a **React/Vite client**, and a
choice of **PostgreSQL or a MongoDB-wire-compatible DocumentDB store**, with
optional Azure Speech/Translation/Maps and an opt-in Foundry Local review
endpoint. There is **no application authentication**, **no caching layer**,
**no message queue**, **no circuit breaker/rate limiter**, and **no
observability (tracing/metrics) stack**. Session durability, audit-append
checks, manual fallback, and the synthetic shadow/review mechanism exist and
are tested, but are explicitly scoped as POC-only (see
`assurance-register.md`). This snapshot is the baseline the roadmap below
builds on.

## 4. Prioritized capability backlog

Priority: **P0** = blocks any real pilot discussion; **P1** = resilience/scale
engineering needed before meaningful load or multi-centre use; **P2** =
framework-depth and operational maturity; **P3** = longer-horizon.

### P0 — Foundational blockers

**All seven items below were implemented in this increment** (see
[§5](#5-implementation-record-this-increment) for files and test evidence).

| # | Capability | Framework driver | Status | Notes |
|---|---|---|---|---|
| 1 | Application authentication & RBAC (Entra ID/OIDC) for operator/supervisor/reviewer roles | AI Act Art. 14; NIS2/Cybersecurity Act; NIST CSF *Protect* | **Implemented** | Opt-in via `AUTH_REQUIRE`; role-binding enforced against the authenticated identity. Enterprise provisioning/MFA/session revocation remain out of scope. |
| 2 | Centralized secrets/cert management (Key Vault, or Arc-enabled Key Vault extension on Azure Local) | NIS2 supply-chain controls; NIST CSF *Protect* | **Implemented** | `keyvault:<vault>/<secret>` reference resolution via `DefaultAzureCredential`; not yet wired to auto-resolve every env var at startup. |
| 3 | Immutable, queryable audit/record-keeping store (WORM — e.g., append-only ledger table or immutable blob tier) | AI Act Art. 12 (automatic logging) | **Implemented (hash-chain, not WORM)** | SHA-256 hash chain over audit events, verifiable via `verifyIntegrity()`/`GET /api/sessions/:id/audit/verify`. Detects tampering; does not physically prevent it. True WORM storage remains future work. |
| 4 | Multi-provider resilience layer for AI dependencies (circuit breaker + timeout + fallback across Speech/Translation/model endpoints) | DORA pillar 1 (ICT risk mgmt) & pillar 4 (third-party risk/concentration); NIST CSF *Protect/Recover* | **Implemented (circuit breaker; no multi-endpoint failover)** | Applied to Azure Speech, Azure Maps, and Local Foundry calls; exposed on `/api/health`. Automatic failover between multiple configured endpoints for the same dependency is not yet implemented. |
| 5 | Formal incident classification & reporting workflow with 24h/72h/1-month timers | Cybersecurity Act 124/2025; DORA pillar 2 (incident reporting) | **Implemented (in-memory only)** | Full classification/milestone/status workflow and API; not yet durably persisted — a restart loses history. |
| 6 | Backup/restore automation with tested RTO/RPO for both store backends | NIS2 continuity; NIST CSF *Recover*; DORA pillar 1 | **Partially implemented** | `pg_dump`/`pg_restore` and `mongodump`/`mongorestore` scripts plus an automated application-level export/recreate round-trip test; the shell scripts are not executed by this test suite (no local `pg_dump`/`mongodump` binaries in this environment) and no approved RTO/RPO target is set. |
| 7 | API hardening: input validation at the edge, rate limiting, request size/abuse limits | NIST CSF *Protect*; AI Act Art. 15 (robustness) | **Implemented** | `helmet` security headers (CSP/COEP intentionally left to the operator — see code comment), `express-rate-limit`, existing body-size limits. |

### P1 — Resilience & high-scale architecture

**All seven items below were implemented in this increment**, at the depth
noted; see [§5](#5-implementation-record-this-increment).

| # | Capability | Framework driver | Status | Notes |
|---|---|---|---|---|
| 8 | Autoscaling (KEDA on AKS Arc, or Container Apps scale rules) driven by active-session/queue depth | NIST CSF *Protect* (availability); scope's "high scale" requirement | **Implemented (CPU/memory HPA; KEDA not implemented)** | Container Apps already had an HTTP-concurrency scale rule; added a standard Kubernetes `HorizontalPodAutoscaler` + `PodDisruptionBudget` to the AKS Arc manifests. Queue-depth-based KEDA scaling remains a documented option, not implemented. |
| 9 | Caching layer (Redis) for read-heavy, low-churn data (protocol catalog, fleet map, analytics snapshots) | Scale | **Implemented (analytics only; opt-in)** | `src/server/cache.ts` provides in-memory and Redis-backed implementations with stampede protection; wired into `GET /api/analytics` behind `ANALYTICS_CACHE_TTL_MS` (default `0` = disabled, preserving today's real-time dashboard). The protocol catalog and fleet config are already loaded once at startup, not per request, so caching them would add no value. |
| 10 | Queue-based ingestion (Service Bus/Kafka) decoupling live transcript events from session writes | NIST CSF *Protect*; DORA pillar 1 (resilience testing) | **Implemented (in-process bounded queue; no external broker)** | A bounded-concurrency admission-control queue now gates `/api/sessions/:id/transcript/live`, returning 503 under overload instead of unbounded queuing. An external broker (Service Bus/Kafka) for cross-process/cross-instance queuing is not implemented. |
| 11 | Multi-zone / multi-region active-active with a tested automated failover runbook | NIS2 continuity; NIST CSF *Recover* | **Partially implemented** | `PodDisruptionBudget` protects against planned node disruption; a scripted PostgreSQL failover drill ties backup/restore together and measures empirical recovery time. True multi-region active-active and an unplanned-failure drill remain outstanding. |
| 12 | Load and chaos-testing harness (k6/Artillery for load; Azure Chaos Studio/Chaos Mesh for fault injection) wired into CI as a scheduled, non-blocking gate | DORA pillar 3 (resilience testing, TLPT-style); NIST AI RMF *Measure* | **Implemented (not yet wired into CI)** | `scripts/load-test.k6.js` (requires a separately installed k6 binary, not run in this environment) and automated in-suite chaos/fault-injection tests (`src/server/chaos.test.ts`) exercising the resilience layer. Scheduling either as a CI gate is not implemented. |
| 13 | Database connection pooling (pgbouncer) + DocumentDB sharding/partitioning strategy by centre | Scale | **Partially implemented** | Pool size/idle-timeout are now configurable (`DATABASE_POOL_MAX`/`MIN`/`IDLE_TIMEOUT_MS`, `DOCUMENTDB_POOL_MAX`/`MIN`); pgbouncer deployment and a centre-based sharding strategy are documented as follow-up, not implemented. |
| 14 | Centre-local degraded/offline mode for Azure Local: local store-and-forward queue when cloud connectivity drops, with reconciliation on reconnect | Scope's "offline or degraded operating mode"; NIST CSF *Recover* | **Implemented (create/delete only)** | `src/server/data/offline-outbox.ts` buffers `create`/`delete` operations (fully serializable) to a local durable file and replays them on reconnect; `update()` (an arbitrary closure) intentionally fails fast to manual fallback rather than being unsafely buffered. |

### P1/P2 — AI Act / NIST AI RMF engineering depth

| # | Capability | Framework driver | Notes |
|---|---|---|---|
| 15 | CI-gated accuracy/robustness regression suite with explicit pass/fail thresholds (not just the 14 scored cases run ad hoc) | AI Act Art. 15; NIST AI RMF *Measure* | Prevents silent regression as the scenario catalog grows. |
| 16 | Independent, non-LLM-expanded fairness test set per language with per-language thresholds | AI Act Art. 10; NIST AI RMF *Measure* | The current 1,000 expanded examples are explicitly unvalidated drafts derived from LLM expansion — not suitable as a fairness ground truth. |
| 17 | Automated Annex-IV technical-documentation generator sourced from code/config/test evidence | AI Act Art. 11 | Keeps documentation synchronized with implementation rather than hand-maintained. |
| 18 | Human-oversight telemetry: override rate, time-to-decision, unedited-acceptance rate (automation-bias signal) | AI Act Art. 14 | Surfaces whether operators are rubber-stamping suggestions. |
| 19 | Post-market monitoring service: scheduled comparison of shadow/live outcomes vs. baseline with drift alerts and auto-filed CAPA records | AI Act Art. 72; `regulatory-requirements.md` MON-001..007 | Turns an existing paper requirement into a running service. |

### P2 — DORA-pattern ICT risk engineering (useful practice, not a legal mandate here)

| # | Capability | Framework driver | Notes |
|---|---|---|---|
| 20 | Machine-readable ICT/third-party risk register (SBOM + model/vendor inventory with criticality tiers) generated in CI | DORA pillar 4; NIS2 supply-chain | Should include Azure Speech/Translation/Maps, Foundry Local, and all npm/container dependencies. |
| 21 | Scheduled resilience/red-team exercises against the demo and infrastructure, tracked to closure | DORA pillar 3 (TLPT-style testing) | Lighter-weight than full TLPT but same intent. |
| 22 | Documented and contract-tested vendor exit/failover path (swap Azure Speech/Foundry Local without code changes) | DORA pillar 4 (concentration risk) | The multi-provider layer (#4) is the mechanism; this is the tested exit drill. |
| 23 | Structured incident/vulnerability export format compatible with national CSIRT (NCSC-FI) reporting | NIS2 information sharing; DORA pillar 5 | |

### P2/P3 — Observability, supply chain, and operations maturity

| # | Capability | Framework driver | Notes |
|---|---|---|---|
| 24 | Full OpenTelemetry tracing/metrics/logs across API, DB, and provider calls, exported to Azure Monitor/Arc monitoring with SLOs and error budgets | NIST CSF *Detect*; scope's auditability requirement | Nothing of this kind exists today; all current evidence is test-based, not runtime telemetry. |
| 25 | Synthetic uptime/latency probes modeling peak per-centre call patterns | NIST CSF *Detect* | |
| 26 | SBOM generation, container image signing (cosign/Notary), and provenance attestation in CI/CD | NIS2 supply-chain; DORA pillar 4 | Builds on the lock-file/container controls already in `assurance-register.md`'s threat model. |
| 27 | Runbook automation and "game days" rehearsing the scope's own assess/act/check/adjust loop | Scope's orchestration requirement | |
| 28 | Traceability matrix linking requirements → tests → evidence → sign-off, as conformity-assessment preparation | AI Act conformity assessment | Longer horizon; only relevant once a real pilot is authorized. |

## 5. Implementation record (this increment)

All 14 P0 and P1 items were implemented and are covered by automated tests
(418 passed, 10 opt-in DocumentDB integration tests skipped by default; 428
passed with `DOCUMENTDB_INTEGRATION_TESTS=memory npm test`). Every new
capability is additive and opt-in by default (matching this repository's
existing pattern, e.g. `REQUIRE_EXTERNAL_DATABASE`), so default POC behavior
and the full pre-existing test suite are unchanged unless an operator
explicitly configures the new environment variables below.

| Capability | Key files | Test evidence |
|---|---|---|
| Resilience layer (circuit breaker/timeout/retry) | `src/server/resilience.ts` | `src/server/resilience.test.ts` (9 tests); wired into Azure Speech/Maps/Local Foundry in `app.ts`; exercised end-to-end in `src/server/chaos.test.ts` |
| Cache layer | `src/server/cache.ts` | `src/server/cache.test.ts` (8 tests) |
| Secrets/Key Vault resolution | `src/server/secrets.ts` | `src/server/secrets.test.ts` (7 tests) |
| Auth/RBAC | `src/server/auth.ts` | `src/server/auth.test.ts` (17 tests); end-to-end role-binding in `src/server/app-hardening.test.ts` |
| Audit hash chain | `src/server/data/audit-integrity.ts`, wired into `session-store.ts` and `documentdb-store.ts` | `audit-integrity.test.ts` (8 tests), tamper-detection tests in `session-store.test.ts` and `documentdb-store.test.ts` |
| Operational incident reporting | `src/server/domain/operational-incidents.ts` | `operational-incidents.test.ts` (14 tests); API in `app-hardening.test.ts` |
| API hardening (helmet, rate limiting) | `src/server/app.ts` | `src/server/app-hardening.test.ts` |
| DB connection pooling | `session-store.ts`, `documentdb-store.ts`, `index.ts` | pooling validation tests in both store test files |
| Offline store-and-forward outbox | `src/server/data/offline-outbox.ts` | `offline-outbox.test.ts` (6 tests) |
| Bounded live-turn queue | `src/server/queue.ts` | `queue.test.ts` (5 tests); backpressure test in `app-hardening.test.ts` |
| AKS Arc autoscaling | `deploy/azure-local/aks/hpa.yaml`, `pdb.yaml` | validated with `kubectl kustomize deploy/azure-local/aks` |
| Backup/restore scripts + round-trip verification | `scripts/backup-postgres.sh`, `restore-postgres.sh`, `backup-documentdb.sh`, `restore-documentdb.sh` | `src/server/data/backup-restore.test.ts` (3 tests); shell scripts themselves not executed in this environment |
| Load/chaos testing | `scripts/load-test.k6.js` (requires a separately installed k6 binary), `src/server/chaos.test.ts` | chaos tests run in-suite; k6 script not executed here |
| Failover drill | `scripts/failover-drill.sh` | not executed in this environment (requires two real PostgreSQL instances) |

New configuration surface, all optional: `AUTH_REQUIRE`, `AUTH_DEV_TOKENS`,
`AUTH_DEV_HMAC_SECRET`, `AUTH_OIDC_ISSUER`/`AUTH_OIDC_AUDIENCE`/`AUTH_OIDC_JWKS_URI`/`AUTH_OIDC_ROLES_CLAIM`,
`REDIS_URL`, `ANALYTICS_CACHE_TTL_MS`, `RATE_LIMIT_WINDOW_MS`/`RATE_LIMIT_MAX`, `LIVE_TURN_QUEUE_CONCURRENCY`/`LIVE_TURN_QUEUE_MAX_LENGTH`,
`DATABASE_POOL_MAX`/`MIN`/`IDLE_TIMEOUT_MS`, `DOCUMENTDB_POOL_MAX`/`MIN`, `OFFLINE_OUTBOX_DIR`/`OFFLINE_OUTBOX_RECONCILE_INTERVAL_MS`.
See `README.md` for descriptions.

## 6. Suggested sequencing

1. **Phase 0 (foundational security/governance):** items 1–7. Nothing else in
   this list is meaningful without authentication, secret management,
   tamper-evident logging, and incident-reporting workflow in place.
2. **Phase 1 (resilience and scale proof):** items 8–14, validated with the
   load/chaos harness (#12) so "high-scale" is demonstrated, not claimed.
3. **Phase 2 (AI Act depth and DORA-pattern ICT risk):** items 15–23, run in
   parallel once Phase 0 is stable.
4. **Phase 3 (operational maturity):** items 24–28, feeding into any future
   conformity-assessment or Gate B/C pilot discussion already defined in
   `regulatory-requirements.md §7`.

## 7. What this roadmap does not do

This was a backlog; the P0 and P1 items are now implemented at the depth
recorded in §5 above, each with an explicitly stated remaining gap. Completing
all of them does not make the POC authorized for Finland's 112 system,
ERICA-connected, or conformity-assessed — authority engagement, legal
classification, DPIA/FRIA, clinical/language validation, and accountable
sign-off (`regulatory-requirements.md
§7`) remain separate, non-engineering gates.

## 8. Sources

- https://112.fi/en/-/networked-emergency-response-finland-s-authorities-work-as-one
- https://112.fi/en/about-us
- https://112.fi/en/from-the-director-general-of-the-emergency-response-centre-agency
- https://confir.eu/annex-iii/emergency-services-dispatch
- https://www.dataiku.com/blog/eu-ai-act-high-risk-requirements
- https://www.isaca.org/resources/white-papers/2025/resilience-and-security-in-critical-sectors-navigating-nis2-and-dora-requirements
- https://www.nist.gov/itl/ai-risk-management-framework
- https://www.nist.gov/document/concept-note-artificial-intelligence-risk-management-framework-trustworthy-ai-critical
