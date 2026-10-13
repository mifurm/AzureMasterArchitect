# Case Study Scope: Agentic 112 Emergency Dispatch Support

## Case study

- **Case:** 29
- **Title:** Agentic 112 Emergency Dispatch Support for a Finnish Emergency Response Centre Agency
- **Industry:** Public safety and emergency services
- **Headquarters:** Finland
- **Operating context:** A national, bilingual emergency-response environment with regional ties
- **Primary regulations:** Finnish Emergency Response Centre Act, GDPR, EU AI Act requirements for high-risk public-safety systems, and the European Emergency Communications Code (EECC)

## Problem to solve

The national 112 agency handles approximately **2.7 million calls per year across six centres** while facing chronic operator shortages.

Call takers must determine and coordinate, within seconds:

- caller location;
- caller language;
- medical-triage protocol;
- the next questions to ask;
- available and suitable response resources; and
- the incident record.

Capacity is also consumed by non-urgent contacts. Multilingual calls and technical channels are difficult to serve consistently, and manual processes make response quality dependent on the individual operator.

## Transformation objective

Introduce an agentic support system that:

1. assists call takers with real-time transcription and translation;
2. structures caller information as the call progresses;
3. provides triage-protocol guidance and recommends the next questions;
4. verifies caller location;
5. handles only clearly defined non-emergency contacts within approved scripts;
6. proposes suitable dispatch resources using availability, location, and capability;
7. produces a structured post-call incident-record draft; and
8. keeps a human responsible for every emergency dispatch decision.

## In scope

### Call Assist Agent

- Transcribe calls in real time.
- Translate supported languages.
- Extract and structure caller information.
- Assist the operator without taking control of the call.
- **Autonomy:** L1, assistive.

### Triage Guidance Agent

- Guide the call taker through approved protocols.
- Recommend the next questions.
- **Autonomy:** Approximately L1-L2, recommendation only.

### Non-Urgent Contact Agent

- Handle non-emergency contacts that fit approved scripts and scope.
- Escalate contacts that are urgent, ambiguous, unsupported, or outside policy.
- **Autonomy:** L3, but only inside defined boundaries.

### Dispatch Proposal Agent

- Propose response units based on availability, location, and required capability.
- Present the proposal to a human decision-maker.
- **Autonomy:** L1, recommendation only.

### Incident Record Agent

- Generate a structured incident-record draft after the call.
- Leave final review and acceptance to the operator.
- **Autonomy:** L2, autonomous drafting.

### Orchestration

- Embed all agents in the call-taker workflow.
- Respect strict latency budgets.
- Require human approval for dispatch decisions.
- Log agent outputs with the call recording for auditability.
- Close each call-flow gap through an assess, act, check, and adjust loop.

## Explicitly out of scope

- Autonomous emergency dispatch.
- Replacing the call taker for urgent or uncertain emergency calls.
- Autonomous medical, police, fire, or rescue decisions.
- Unscripted autonomous handling of non-urgent contacts.
- Changing statutory emergency-response responsibilities.
- Deployment without conformity assessment, security review, resilience controls, and human oversight.

## Governance, safety, and evaluation

The solution must address:

- high-risk AI conformity under the EU AI Act;
- human-in-the-loop dispatch approval;
- GDPR and applicable Finnish emergency-response law;
- complete traceability of recommendations and operator decisions;
- language-fairness testing for **Finnish, Swedish, Sámi, English, Russian, and Arabic**;
- resilience and an offline or degraded operating mode;
- national-security review of the hosting model;
- clear confidence indicators and escalation paths; and
- prevention of automation bias.

## Expected outcomes and finish-line measures

The case study is successful only when the proposed solution can credibly demonstrate:

- **15% reduction in call-handling time**;
- **30% deflection of non-urgent contacts**;
- **60% reduction in reporting effort**;
- improved multilingual service quality;
- reliable escalation when a case exceeds an agent's authority;
- a human decision for every emergency dispatch; and
- an auditable record of agent outputs, recommendations, and approvals.

## Business justification

- Even a one-second saving per call creates measurable value at national call volumes.
- A 15% reduction in handling time across roughly 2.7 million annual calls could release capacity comparable to approximately **18 additional operators**.
- Faster handling of emergency calls can improve real-world outcomes.
- Operator shortages are already a binding capacity constraint.
- Multilingual calls routinely receive slower service.
- Delaying the work increases the risk of continued answer-time pressure and of designing too late for high-risk AI conformity.

## Why now

- Finland's emergency communications environment is evolving.
- Staffing shortages are already affecting service targets.
- EU AI Act obligations for high-risk public-safety use cases require conformity to be designed in early rather than added after implementation.

## Stakeholders

- **Executive sponsor:** Director-General of the Emergency Response Centre Agency
- **Government stakeholder:** Finnish Ministry of the Interior
- **Primary users:** 112 call takers and dispatch personnel
- **Affected public:** Emergency callers, including multilingual callers and people using technical or alternative channels

## Case-study deliverable

Prepare a solution story and demonstration that covers:

1. the customer and operational problem;
2. the business justification and motivation;
3. the end-to-end call flow;
4. how the agents cooperate during the call;
5. a speech-to-text-enabled demonstration;
6. human approval and escalation points;
7. safety, compliance, hosting, and resilience;
8. measurable outcomes; and
9. clearly stated assumptions for information not supplied in the case.

The handwritten notes suggest a **15-minute story/presentation** within a **60-minute working window**, with emphasis on business justification, motivation, explicit assumptions, the February Tech Connect context, and a demo that moves from the customer's problem through the call flow to the proposed solution.

## Scope statement

Design and demonstrate a compliant, resilient, multilingual agentic assistant for Finland's 112 call-taker workflow. It may transcribe, translate, structure information, guide triage, automate approved non-urgent scripts, recommend dispatch resources, and draft incident records. It must not autonomously dispatch emergency resources or replace human judgment in urgent, uncertain, or safety-critical decisions.
