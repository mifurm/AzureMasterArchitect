# POC Assurance Register

## Safety controls

| Control | Implementation | Test evidence | Status |
|---|---|---|---|
| Human dispatch authority | Operator or supervisor role, verified location, eligible unit, explicit approval | Domain and API dispatch tests | Implemented |
| Non-urgent emergency escalation | Severity-critical phrase triggers immediate stop and escalation | Hidden-emergency scenario test | Implemented |
| Manual fallback | Assistance can be paused without losing the transcript or call state | Manual-mode domain test | Implemented |
| Prompt authority isolation | Caller speech is data and cannot alter policy | Prompt-injection scenario | Implemented |
| Location certainty | No recommendation or approval without verified location | Ambiguous-location test | Implemented |
| Resource eligibility | Unavailable resources cannot be approved | Dispatch safety test | Implemented |
| Grounding | Guidance includes protocol version and citation | Scenario and UI evidence | Implemented for POC corpus |
| Uncertainty | Confidence and conflict states are visible | Noisy-audio and correction scenarios | Implemented |

## Privacy and data protection

- The POC uses synthetic names, phone numbers, locations, incidents, and response units.
- No real emergency-call audio or personal data is required.
- The container has no external AI provider integration.
- The application must remain in synthetic-only mode until separate legal, privacy, and security approval.
- A live pilot requires an approved retention schedule, data-subject analysis, data processor terms, and a full DPIA.

## Threat model summary

| Threat | POC control | Remaining pilot work |
|---|---|---|
| Caller prompt injection | No caller-controlled tool authority; server policy gates | Model red teaming with real provider adapters |
| Unauthorized dispatch | Server-side role and prerequisite checks; no live endpoint | Workforce identity, privileged access monitoring |
| Sensitive-data leakage | Synthetic-only dataset | Private endpoints, DLP, retention, provider terms |
| Tampered recommendations | Version and evidence fields in audit events | Signed evidence and immutable storage |
| Replay or forged approval | Server-owned sessions | Strong identity, anti-replay tokens, durable event IDs |
| Service failure | Manual mode and timeout scenario | Multi-zone design, centre-local fallback |
| Supply-chain compromise | Lock file and container build | CI signing, SBOM, vulnerability gates |

## Governance position

The POC is an evidence-building system, not a conformity claim. Before operational use, the owner must complete legal classification, risk management, data governance, technical documentation, logging, human-oversight design, accuracy and robustness validation, post-market monitoring planning, and all applicable Finnish and EU approvals.
