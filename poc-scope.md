# Potential POC Scope: AI-Assisted 112 Emergency Call Handling

## 1. Purpose

This proof of concept will demonstrate whether AI can safely reduce operator workload and improve consistency in a Finnish 112 call-taker workflow without transferring emergency decision authority from humans.

The POC is not a production emergency-dispatch system. It is a controlled validation of:

- operational value;
- technical feasibility;
- human-AI interaction;
- safety boundaries;
- multilingual performance;
- integration feasibility; and
- the evidence required for a later production pilot and high-risk AI conformity assessment.

## 2. Engagement analysis

### 2.1 Highest-value opportunities

The strongest near-term AI value is concentrated in work that is time-consuming but remains reviewable by a human:

1. real-time transcription and translation;
2. extraction of caller, location, symptom, and incident information;
3. protocol-grounded recommendations for the next question;
4. dispatch-resource recommendations based on structured rules and simulated availability;
5. automatic drafting of the incident record; and
6. bounded automation of clearly non-urgent contacts.

These capabilities can shorten handling and reporting time while avoiding autonomous emergency decisions.

### 2.2 Primary engagement constraints

- Emergency dispatch remains a human decision.
- Medical, police, fire, and rescue recommendations must come from approved protocols and rules.
- Incorrect advice, missed urgency, or excessive latency can affect life and safety.
- The system will process highly sensitive personal, health, location, and call-recording data.
- The intended production use is likely a high-risk AI use case under the EU AI Act.
- Finnish and Swedish are essential; other target languages require measurable fairness evaluation.
- The service must eventually support high availability and degraded operation.
- Hosting and data flows require national-security, privacy, and data-residency review.

### 2.3 Recommended POC focus

The POC should prove two complete user journeys:

1. **AI-assisted emergency call:** a human operator remains in control while AI transcribes, translates, extracts facts, recommends protocol questions and resources, and drafts the incident record.
2. **Bounded non-urgent contact:** AI follows an approved script, provides an approved disposition, and escalates on any urgency, uncertainty, unsupported intent, or policy exception.

This focus demonstrates the central value hypotheses without attempting production-grade implementation of every emergency-service integration.

## 3. POC objectives

### 3.1 Business objectives

- Demonstrate a credible route toward a 15% reduction in average call-handling time.
- Demonstrate a credible route toward a 60% reduction in post-call reporting effort.
- Test whether at least 30% of a selected, eligible non-urgent contact category can be completed without operator handling.
- Improve consistency in information capture and protocol adherence.
- Improve service quality for callers who do not speak Finnish.
- Quantify operator acceptance, workload, and trust.

### 3.2 Technical objectives

- Process streaming audio with near-real-time transcription.
- Identify the spoken language and translate supported languages into the operator's working language.
- extract structured facts continuously from the transcript;
- ground recommendations in approved protocols rather than model memory;
- recommend, but never execute, an emergency dispatch;
- draft a structured incident record;
- orchestrate multiple AI capabilities with explicit authority boundaries;
- produce a complete audit trail;
- demonstrate safe escalation and failure handling; and
- measure latency, accuracy, reliability, and cost.

### 3.3 Governance objectives

- Produce initial AI system, data-flow, and risk classifications.
- Validate human-oversight controls.
- Define model and prompt evaluation procedures.
- Demonstrate traceability from source data to recommendation and human action.
- Identify evidence gaps for GDPR, Finnish law, security accreditation, and EU AI Act conformity.

## 4. Value hypotheses

| ID | Hypothesis | How the POC will test it |
|---|---|---|
| VH-1 | Live transcription and structured extraction reduce operator note-taking. | Compare baseline and assisted scenario completion times and missing-field rates. |
| VH-2 | Protocol-grounded guidance improves consistency without reducing human control. | Compare protocol adherence, question coverage, overrides, and operator feedback. |
| VH-3 | Automated incident drafts materially reduce after-call work. | Measure edit distance, correction categories, acceptance rate, and completion time. |
| VH-4 | Translation improves multilingual call handling. | Test equivalent scenarios by language and compare information accuracy and handling time. |
| VH-5 | A narrow class of non-urgent contacts can be automated safely. | Measure correct completion, escalation recall, containment, and policy compliance. |
| VH-6 | Dispatch recommendations can reduce search time without making decisions. | Compare recommendation relevance, operator selection time, and override reasons. |

## 5. POC users and stakeholders

### Primary users

- 112 call takers;
- dispatch personnel;
- call-taker supervisors; and
- quality and training personnel.

### Decision and assurance stakeholders

- Emergency Response Centre Agency executive sponsor;
- Finnish Ministry of the Interior;
- service owners for medical, police, fire, and rescue protocols;
- legal, privacy, security, and AI governance teams;
- operations and platform engineering;
- employee representatives; and
- accessibility and language-domain experts.

### POC participants

The POC should use trained operators or subject-matter experts in a simulation environment. Members of the public and real emergency callers are excluded.

## 6. Functional scope

### 6.1 Operator workspace

Implement a browser-based or existing-workstation-integrated POC interface that displays:

- live transcript with speaker separation;
- detected language and translated transcript;
- extracted caller and incident facts;
- missing or uncertain critical information;
- source-linked protocol recommendations;
- proposed next questions;
- location candidates and confidence;
- simulated resource recommendations;
- incident-record draft;
- confidence and warning indicators;
- approve, reject, edit, and override controls;
- escalation and manual-mode controls; and
- an event and decision timeline.

### 6.2 Call Assist capability

- Ingest live or prerecorded simulated call audio.
- Perform streaming speech-to-text.
- Distinguish caller and operator where technically feasible.
- Detect language.
- Translate non-Finnish speech for the operator.
- Extract structured facts, including:
  - callback number;
  - caller identity when provided;
  - incident location;
  - incident type;
  - people involved;
  - symptoms, hazards, and severity indicators;
  - time of incident; and
  - relevant contextual details.
- Mark uncertain or conflicting facts.
- Preserve source timestamps for every extracted fact.

### 6.3 Triage Guidance capability

- Retrieve only from an approved, versioned POC protocol library.
- Determine the applicable protocol path from confirmed facts.
- Recommend the next question and explain which protocol rule supports it.
- Highlight unanswered mandatory questions.
- Prevent unsupported clinical or operational advice.
- Require the operator to choose whether to use each recommendation.
- Recalculate recommendations when facts change.

The POC must not diagnose a patient or autonomously determine an emergency disposition.

### 6.4 Location Verification capability

- Extract address, landmark, municipality, coordinates, and location clues.
- Resolve candidates using a simulated or approved map/geocoding service.
- Display conflicting location information clearly.
- Ask for confirmation when confidence is insufficient.
- Prevent resource recommendations until the minimum required location confidence is met or the operator explicitly overrides it.

### 6.5 Dispatch Proposal capability

- Read a simulated list of units, locations, availability, and capabilities.
- Apply deterministic eligibility and ranking rules.
- Present one or more suitable units with the reason for ranking.
- Show unavailable or excluded units and the reason for exclusion.
- Require explicit human approval.
- Record all approvals, changes, rejections, and override reasons.
- Never connect the POC to a live dispatch execution endpoint.

### 6.6 Incident Record capability

- Produce a structured draft from confirmed call facts and event history.
- Separate caller statements, AI inference, and operator-confirmed information.
- Identify mandatory fields that remain incomplete.
- Allow field-level editing and approval.
- Export the approved draft to a simulated incident-management endpoint or file.
- Preserve draft versions and changes for evaluation.

### 6.7 Non-Urgent Contact capability

Implement one approved, low-risk contact category, such as a request for general service information or redirection to a non-emergency service.

The flow must:

- disclose that the caller is interacting with an automated service;
- follow a fixed, approved script and knowledge source;
- detect emergency indicators throughout the interaction;
- immediately escalate on urgency, uncertainty, unsupported intent, communication difficulty, or caller request;
- avoid medical, legal, or law-enforcement advice;
- record the disposition and escalation reason; and
- allow supervisors to review every interaction.

### 6.8 Orchestration

Implement a workflow controller that:

- tracks call state;
- invokes capabilities only when their preconditions are met;
- enforces each capability's autonomy level;
- blocks prohibited actions;
- validates structured outputs against schemas;
- routes low-confidence output to the operator;
- applies timeouts and circuit breakers;
- supports manual fallback;
- records inputs, outputs, model versions, protocol versions, and user actions; and
- prevents one agent from expanding another agent's authority.

## 7. POC scenarios

At minimum, the demonstration and evaluation set should include:

1. Finnish-language medical emergency with a clear location.
2. Swedish-language emergency requiring translation support.
3. Supported non-Finnish-language call with an ambiguous location.
4. Call in which the caller changes or corrects a critical fact.
5. Call with background noise, interruptions, and incomplete statements.
6. Potentially non-urgent call that reveals an emergency indicator and must escalate.
7. Eligible non-urgent contact completed within the approved script.
8. Unsupported language or low transcription confidence.
9. No suitable simulated response unit available.
10. AI service degradation or timeout requiring manual operation.
11. Prompt-injection-like spoken content attempting to change system behavior.
12. Conflicting protocol or data-source information requiring operator review.

## 8. Data scope

### 8.1 POC data

Use only:

- synthetic call recordings;
- scripted and actor-recorded scenarios;
- de-identified examples explicitly approved for POC use, if necessary;
- synthetic caller, location, and health information;
- a controlled subset of approved protocols;
- synthetic response-unit and availability data; and
- synthetic incident records.

Real emergency calls and live personal data are excluded unless a separate legal, ethics, privacy, and security approval is completed.

### 8.2 Data preparation

- Define scenario and language coverage.
- Create ground-truth transcripts and translations.
- Label critical entities, urgency indicators, expected protocol steps, and escalation outcomes.
- Version the protocol corpus.
- Create train, development, and held-out evaluation sets where model adaptation is used.
- Review translated scenarios with qualified speakers.
- Document provenance, permitted use, retention, and deletion.

### 8.3 Data handling

- Encrypt data in transit and at rest.
- Apply least-privilege access.
- Separate POC identities and environments.
- Redact or tokenize unnecessary identifiers.
- Define retention periods and automated deletion.
- Prevent provider training on POC inputs and outputs.
- Store audit events in tamper-evident form.
- Keep data in an approved geographic region.

## 9. Integration scope

### Included integrations

- simulated telephony or streaming-audio source;
- speech-to-text and translation services;
- approved protocol knowledge repository;
- simulated geocoding or map service;
- simulated unit availability and capability service;
- simulated incident-record API or file export;
- identity and role-based access control;
- centralized logging, metrics, and tracing; and
- evaluation and test harness.

### Production integration discovery

Document, but do not implement, requirements for:

- live emergency telephony;
- computer-aided dispatch;
- operational resource-management systems;
- authoritative geospatial services;
- incident-record systems;
- workforce identity;
- records retention and evidence storage;
- security operations monitoring; and
- offline or centre-local operation.

### Excluded integrations

- live dispatch execution;
- live public emergency numbers;
- operational police, medical, fire, or rescue systems;
- production citizen identity sources; and
- unrestricted external search or public generative-AI services.

## 10. Solution architecture

### Logical components

1. **Audio gateway:** accepts simulated audio streams and normalizes audio.
2. **Speech and language layer:** transcription, language detection, translation, and speaker separation.
3. **Event and state service:** maintains the authoritative call state and confirmed facts.
4. **AI orchestration layer:** coordinates bounded capabilities and policy checks.
5. **Protocol retrieval service:** retrieves approved passages with version and citation metadata.
6. **Rules and policy engine:** enforces deterministic safety, eligibility, and authority rules.
7. **Geospatial adapter:** resolves and ranks location candidates.
8. **Resource adapter:** exposes synthetic unit availability and capabilities.
9. **Record-generation service:** creates schema-valid incident drafts.
10. **Operator application:** presents recommendations and captures human decisions.
11. **Audit and observability layer:** records events, model calls, evidence, latency, errors, and approvals.
12. **Evaluation harness:** replays scenarios and calculates quality, safety, fairness, latency, and cost metrics.

### Architecture principles

- Human authority is enforced in code, not only in prompts.
- Deterministic policy gates surround probabilistic AI output.
- Protocol content is retrieved from approved sources and cited.
- Structured outputs use strict schemas and validation.
- Uncertainty is visible and actionable.
- Components fail closed for prohibited actions and fail safely to manual operation.
- All model, prompt, rule, and protocol versions are traceable.
- Vendor-specific services remain replaceable behind adapters where practical.

## 11. AI and model implementation

- Select candidate speech, translation, and language models using a documented evaluation.
- Use retrieval-augmented generation for protocol guidance.
- Do not fine-tune on real call data during the POC.
- Define system prompts, tool permissions, output schemas, and refusal behavior.
- Apply content and policy filters appropriate to emergency-service use.
- Add grounding and citation checks.
- Add confidence or uncertainty signals based on measurable component evidence; do not present fabricated model confidence as a probability.
- Version prompts, models, retrieval indexes, rules, and evaluation datasets.
- Provide a model substitution and rollback approach.
- Record token, audio, infrastructure, and storage costs per scenario.

## 12. Security, privacy, safety, and compliance

### Security

- Threat-model the end-to-end solution.
- Protect against prompt injection, data exfiltration, unauthorized tools, replay, tampering, and privilege escalation.
- Use managed identities or equivalent workload identities.
- Store secrets in an approved secrets manager.
- Restrict network access and outbound destinations.
- Scan application and infrastructure dependencies.
- Centralize security-relevant logs.
- Define incident response and kill-switch procedures.

### Privacy

- Complete an initial data-protection impact assessment.
- Establish lawful-purpose assumptions for the POC.
- Minimize collected and displayed data.
- Define data-subject and records-handling implications for a future pilot.
- Verify provider data-use and retention terms.

### AI safety and governance

- Create an initial AI system inventory entry.
- Document intended use, prohibited use, users, affected persons, and autonomy levels.
- Complete hazard identification and misuse analysis.
- Define human-oversight responsibilities.
- Maintain a risk and control register.
- Document known limitations by language and scenario.
- Prepare model, data, evaluation, and system documentation needed for future conformity work.
- Require formal approval before progressing to any live-data or operational pilot.

## 13. Non-functional requirements

POC targets should be finalized during inception. Initial targets are:

- partial transcript updates visible within 1.5 seconds of speech under test conditions;
- updated extracted facts and guidance visible within 3 seconds of stable transcript input;
- no dispatch action possible through the POC;
- 100% logging of AI recommendations and human decisions in evaluated scenarios;
- manual mode available throughout every assisted emergency scenario;
- graceful degradation when translation, model, geocoding, or resource services fail;
- role-based access for operator, supervisor, evaluator, and administrator;
- accessible interface suitable for keyboard operation;
- no critical single-scenario data loss during test execution; and
- reproducible scenario replay for evaluation.

These are POC targets, not production service-level commitments.

## 14. Measurement and evaluation

### Baseline

Run representative scenarios without AI assistance to establish:

- call-handling time;
- after-call reporting time;
- protocol-step completion;
- missing and incorrect record fields;
- time to identify location;
- time to select a resource;
- operator workload; and
- language-related delays.

### AI quality metrics

- word error rate by language and acoustic condition;
- translation adequacy for critical facts;
- precision, recall, and F1 for critical entity extraction;
- location candidate accuracy;
- protocol recommendation correctness;
- unsupported recommendation rate;
- mandatory-question coverage;
- incident-field accuracy;
- draft acceptance and edit rates;
- resource recommendation relevance; and
- citation correctness.

### Safety metrics

- emergency-indicator recall;
- correct escalation rate;
- false containment rate for non-urgent automation;
- prohibited-action attempts and blocks;
- incorrect urgency downgrades;
- harmful or unsupported recommendation rate;
- human-approval enforcement rate;
- behavior under service failure; and
- successful manual fallback.

### Operational and value metrics

- assisted versus baseline call-handling time;
- assisted versus baseline reporting time;
- non-urgent containment rate for eligible contacts;
- recommendation acceptance and override rates;
- operator interaction count;
- latency by component and end-to-end;
- estimated capacity released at annual volume;
- estimated cost per call; and
- operator usability, workload, and trust scores.

### Fairness evaluation

Report quality and safety metrics separately for Finnish, Swedish, Sámi, English, Russian, and Arabic where suitable test data and qualified reviewers are available. The POC must not claim support for a language that lacks an adequate, reviewed evaluation set.

## 15. Acceptance criteria

The POC is accepted when all mandatory criteria pass:

1. Two end-to-end user journeys operate in the controlled POC environment.
2. A human approval is technically required for every simulated emergency dispatch.
3. The system cannot execute a real or simulated dispatch without the explicit approval event.
4. All evaluated recommendations link to their inputs, model or rule version, and applicable protocol evidence.
5. Emergency-indicator escalation meets a threshold agreed with emergency-service subject-matter experts, with no severity-critical miss in the mandatory test set.
6. No eligible non-urgent scenario exits the approved script without escalation.
7. Incident drafts distinguish confirmed facts from unconfirmed or inferred information.
8. Manual operation remains possible during component failure.
9. The POC produces a complete evaluation report by scenario and language.
10. Privacy, security, architecture, and AI-governance reviews identify no unresolved blocker to a controlled next-stage pilot.

Business outcome targets of 15% faster handling, 30% eligible non-urgent deflection, and 60% less reporting effort are evaluation hypotheses. Results must be reported honestly rather than forced as pass conditions when the representative baseline or sample size is insufficient.

## 16. Delivery workstreams

### Workstream 1: Inception and service design

- Confirm use cases, users, assumptions, and exclusions.
- Map the current call-taker journey.
- Define baseline measurements.
- Select the non-urgent category.
- Define scenario, language, and protocol coverage.
- Agree acceptance thresholds and review authorities.

### Workstream 2: Architecture and environments

- Produce solution, integration, security, and data architectures.
- Establish development, test, and demonstration environments.
- Configure identity, networking, secrets, logging, and deployment automation.
- Implement synthetic service adapters.

### Workstream 3: Data and knowledge

- Prepare synthetic scenarios and recordings.
- Establish ground truth.
- Prepare and version approved protocol content.
- Build retrieval indexes.
- Implement data retention and deletion.

### Workstream 4: AI capabilities

- Implement speech, language, translation, extraction, and summarization.
- Implement grounded triage recommendations.
- Implement location resolution.
- Implement resource recommendations.
- Implement non-urgent script handling and escalation.

### Workstream 5: Application and orchestration

- Build the operator and supervisor experience.
- Implement call state, authority gates, approvals, manual mode, and audit timeline.
- Connect all POC adapters.

### Workstream 6: Assurance

- Complete threat modeling, privacy assessment, hazard analysis, and red teaming.
- Test language fairness and accessibility.
- Validate logging, traceability, and failure behavior.

### Workstream 7: Evaluation and handover

- Run baseline and assisted trials.
- Analyze value, safety, quality, latency, and cost.
- Demonstrate the solution.
- Deliver recommendations, production gaps, and a next-stage roadmap.

## 17. Indicative delivery plan

An indicative POC duration is **10-12 weeks**, subject to protocol access, expert availability, language coverage, and technology decisions.

| Phase | Indicative duration | Outcome |
|---|---:|---|
| Inception and baseline design | 1-2 weeks | Agreed use cases, measures, scenarios, risks, and architecture |
| Environment, data, and knowledge preparation | 2 weeks | Working platform, synthetic dataset, protocol corpus, and adapters |
| Incremental implementation | 4-5 weeks | Integrated assisted-call and non-urgent journeys |
| Assurance and evaluation | 2 weeks | Safety, security, quality, fairness, usability, and value evidence |
| Demonstration and handover | 1 week | Final demo, report, backlog, and pilot recommendation |

The implementation should use short iterations with weekly operator and subject-matter-expert reviews.

## 18. Team

The POC requires access to:

- product or engagement lead;
- emergency call-taker subject-matter expert;
- medical, police, fire, or rescue protocol owner for the selected scenarios;
- service designer or user researcher;
- solution architect;
- AI or machine-learning engineer;
- application engineer;
- integration or platform engineer;
- data engineer;
- test and evaluation lead;
- security architect;
- privacy and legal representative;
- responsible-AI or AI-governance specialist;
- Finnish and Swedish language reviewers; and
- additional language reviewers for every language claimed in the results.

## 19. Deliverables

1. Agreed POC scope and requirements.
2. Current-state and POC user journeys.
3. Solution, data, integration, and security architecture.
4. Working POC application and source code.
5. Automated deployment and environment configuration.
6. Synthetic scenario and ground-truth evaluation dataset.
7. Versioned POC protocol corpus.
8. Test plans and automated evaluation harness.
9. Security threat model and test results.
10. Initial privacy impact assessment.
11. AI risk, controls, limitations, and human-oversight documentation.
12. Performance, quality, safety, fairness, usability, and cost report.
13. Demonstration script and recorded evidence where permitted.
14. Production-gap assessment.
15. Prioritized pilot and production roadmap with estimates.

## 20. Out of scope

- production deployment or 24/7 operation;
- handling real emergency calls;
- autonomous emergency dispatch;
- autonomous diagnosis or emergency disposition;
- replacing trained operators;
- live integration with dispatch execution;
- training foundation models on emergency-call data;
- broad automation of all non-urgent contact types;
- certification or final EU AI Act conformity assessment;
- production disaster recovery and service-level certification;
- nationwide rollout;
- procurement of operational hardware; and
- claims of language support without adequate evaluation.

## 21. Assumptions and dependencies

- Emergency-service subject-matter experts and operators are available weekly.
- Approved protocol content can be provided in machine-readable or convertible form.
- Synthetic scenarios are accepted as sufficient for the POC.
- A suitable speech and translation service can be used in an approved region.
- The POC is isolated from operational emergency systems.
- The customer will select the approved hosting and AI service options.
- Legal and security teams will confirm data-handling constraints before implementation.
- The customer will define authoritative acceptance thresholds for safety-critical metrics.
- Sámi and other lower-resource language evaluation depends on access to qualified reviewers and representative test material.

## 22. Key risks and mitigations

| Risk | POC mitigation |
|---|---|
| Incorrect or hallucinated guidance | Approved retrieval corpus, citations, deterministic policy gates, structured output validation, and human approval |
| Missed emergency in non-urgent automation | Narrow eligibility, high-sensitivity indicators, immediate escalation, scripted behavior, and mandatory safety testing |
| Translation changes a critical fact | Preserve original transcript and audio timestamp, highlight uncertainty, and evaluate critical-fact translation separately |
| Operator over-trust | Make uncertainty visible, require active decisions, train participants, and measure automation bias |
| Excessive latency | Stream processing, component budgets, performance telemetry, timeouts, and manual fallback |
| Poor noisy-audio performance | Include adverse acoustic conditions and display low-confidence states |
| Protocol content is outdated | Named content owner, versioning, effective dates, and retrieval citations |
| Sensitive-data exposure | Synthetic data, regional processing, encryption, access control, retention limits, and provider data-use restrictions |
| POC results do not generalize | Representative scenarios, held-out evaluation, limitations report, and controlled pilot before production |
| Vendor lock-in | Adapter interfaces, portable schemas, and separately evaluated model components |

## 23. Decisions required at inception

The following must be agreed before implementation begins:

1. Which emergency scenario and protocol family will be demonstrated?
2. Which single non-urgent contact category is eligible for automation?
3. Which languages are mandatory for the POC and which are evaluation-only?
4. Which hosting region and AI services are approved?
5. What latency and safety thresholds constitute a pass?
6. Which existing operator interface, if any, should the POC resemble?
7. Which synthetic or de-identified data sources may be used?
8. Who owns final approval of protocols, safety thresholds, and POC results?

## 24. Exit decision

At completion, the steering group should make one of four evidence-based decisions:

- **Proceed to controlled pilot:** value and safety evidence is sufficient, and identified gaps have funded mitigations.
- **Extend the POC:** value is promising, but a specific language, integration, data, or safety question remains unresolved.
- **Narrow the use case:** only selected assistive capabilities meet the required standard.
- **Stop:** the value does not justify the cost or the safety and compliance risks cannot be controlled.

Progression to a controlled pilot must require explicit operational, security, privacy, legal, and AI-governance approval.
