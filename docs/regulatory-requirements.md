# Regulatory Findings and Solution Requirements

## AI-Assisted Finnish 112 and Hospital Pre-Alert Solution

**Document status:** POC compliance baseline  
**Assessment date:** 13 October 2026  
**Applies to:** Emergency call assistance, triage guidance, dispatch proposals, non-urgent automation, incident-record generation, and hospital pre-alert reporting  
**Data classification in the current POC:** Synthetic only

> This document is a technical compliance baseline, not legal advice or a conformity declaration. Applicability and interpretations must be confirmed with Finnish legal counsel, the Data Protection Officer, clinical safety leadership, Traficom, Fimea, Kanta authorities, and other competent regulators before live processing.

## 1. Purpose

This document consolidates the identified Finnish and EU regulatory findings and translates them into requirements for the solution.

It distinguishes four delivery stages:

1. **POC:** Synthetic data and no operational emergency-system integration.
2. **Live-data pilot:** Restricted live or de-identified data with no uncontrolled operational dependency.
3. **Controlled operational pilot:** Limited operational use with trained staff, monitoring, and regulator-approved safeguards.
4. **Production:** Fully authorised operational service.

No requirement marked for an earlier stage may be deferred to a later stage.

## 2. Current POC position

The POC currently provides:

- synthetic scenarios and records;
- human approval for simulated emergency dispatch;
- server-side operator, dispatcher, and supervisor authority checks;
- visible confidence, conflict, and evidence states;
- protocol citations and version identifiers;
- manual fallback and audited operator notes;
- emergency escalation for non-urgent automation;
- audit events with actor, action, timestamp, detail, and evidence identifier;
- multilingual evaluation samples;
- role simulation;
- safety, value, fairness, and fallback reporting;
- Azure container and infrastructure definitions; and
- documented POC limitations.

The POC does **not** yet provide:

- legally durable statutory records;
- enterprise identity or non-repudiation;
- live emergency or patient-system integration;
- completed DPIA or Fundamental Rights Impact Assessment;
- an AI Act conformity package;
- a medical-device qualification decision;
- Kanta classification or certification;
- NIS2 operational processes;
- approved government cloud assessment;
- production clinical validation;
- production processor or AI-provider contracts; or
- post-market monitoring.

## 3. Regulatory findings

### 3.1 EU AI Act

AI used to evaluate or classify emergency calls, prioritise dispatch, or support first-response dispatch is explicitly listed as a high-risk use case under Annex III of Regulation (EU) 2024/1689.

Likely consequences include:

- formal provider and deployer classification;
- lifecycle risk management;
- controlled data governance;
- technical documentation;
- automatic logging;
- human-oversight design;
- accuracy, robustness, and cybersecurity requirements;
- a provider quality-management system;
- deployer monitoring;
- serious-incident reporting;
- post-market monitoring;
- a Fundamental Rights Impact Assessment for public-sector deployment; and
- conformity assessment before operational use.

Human approval alone does not remove the system from high-risk classification.

### 3.2 GDPR and Finnish data protection

Emergency calls may contain:

- health information;
- location information;
- voice recordings;
- caller and patient identity;
- information about children;
- information about third parties and bystanders;
- language and disability information;
- potentially inferred ethnicity or religious information; and
- police, rescue, or social-care information.

Large-scale use of AI with special-category data and vulnerable data subjects makes a GDPR Article 35 DPIA highly likely to be mandatory.

The controller, joint-controller, and processor roles between the Emergency Response Centre, wellbeing services counties, hospitals, police, rescue services, and technology providers must be resolved for every data flow.

### 3.3 Emergency Response Centre legislation

The Act on Emergency Response Centre Operations 692/2010 governs the collection, use, disclosure, and retention of emergency-call information.

The solution must preserve:

- the statutory purpose of processing;
- the original recording and caller statements;
- lawful information exchange with responding authorities;
- statutory retention;
- secrecy and disclosure classifications; and
- evidential integrity.

The applicable retention period and record categories must be confirmed directly against the current statute and agency records plan. A previously identified 4.5-year ERC-system retention rule must not be implemented without legal confirmation of its scope and exceptions.

### 3.4 Finnish health and social-care client data

The current primary statute is the **Act on the Processing of Client Data in Healthcare and Social Welfare 703/2023**.

The project must determine whether each component is:

- a client information system;
- a component of a client information system;
- an external service producing information for such a system;
- an integration adapter;
- a medical-device component; or
- outside the statutory client-data system definition.

If incident records or hospital pre-alerts enter operational patient systems, Kanta interoperability, registration, testing, certification, logging, and self-monitoring requirements may apply.

### 3.5 Secondary use and Findata

Operational emergency handling is primary use. Training, retrospective validation, research, statistics, and product development using historical health or client data may be secondary use.

The Secondary Use Act 552/2019 was amended, with significant changes effective in 2026. Permit responsibility may involve Findata or individual controllers depending on the data sources and purpose.

No real ERC, Kanta, EMS, or hospital data may be used for model development or evaluation until the purpose and permit route are approved.

### 3.6 Medical-device qualification

Software that provides triage, diagnostic, treatment, monitoring, or clinical decision support may qualify as medical-device software under Regulation (EU) 2017/745.

The following functions are close to this boundary:

- protocol-based triage guidance;
- urgency classification;
- hospital pre-alert recommendations;
- clinical-pathway selection;
- symptom or condition inference; and
- pre-arrival medical guidance.

The system may be subject to both MDR and the EU AI Act. A documented Fimea/MDR qualification and classification assessment is required.

### 3.7 Cybersecurity Act and NIS2

The Finnish Cybersecurity Act 124/2025 transposes NIS2 requirements. Emergency and healthcare entities may be essential or important entities depending on their role and statutory classification.

Required operational capabilities include:

- cybersecurity risk management;
- supply-chain controls;
- vulnerability and patch management;
- continuity and disaster recovery;
- security monitoring;
- incident detection;
- early warning within 24 hours where applicable;
- incident notification within 72 hours where applicable;
- final reporting within one month where applicable; and
- management accountability.

Exact entity classification and reporting authority must be confirmed.

### 3.8 Public administration information management

The Information Management Act 906/2019 requires public-sector lifecycle management, interoperability, information security, responsibility assignments, and information-management-model updates.

Chapter 6a requirements concerning automated decision-making must be assessed for:

- non-urgent automated handling;
- automated record generation;
- automated routing or prioritisation; and
- any decision with legal or similarly significant consequences.

### 3.9 Openness, secrecy, and public records

The Act on the Openness of Government Activities 621/1999 applies to authority records. Emergency and health information is generally confidential, but the authority must still classify, retain, disclose, and respond to information requests lawfully.

AI prompts, outputs, logs, evaluations, overrides, and model versions may become authority records depending on their use.

### 3.10 Accessibility and equivalent emergency access

The Act on the Provision of Digital Services 306/2019 and applicable EU accessibility rules require accessible digital services.

Emergency access obligations also extend beyond the operator UI to:

- real-time text;
- relay services;
- video or sign-language channels where applicable;
- accessible caller location;
- equivalent access for people with disabilities; and
- accessible feedback and complaint processes.

### 3.11 Language rights

The Language Act 423/2003 establishes Finnish and Swedish service rights. The Sámi Language Act 1086/2003 creates additional service obligations in the Sámi homeland.

Fairness metrics do not replace the duty to provide legally required language service.

### 3.12 Government cloud and information security criteria

Azure deployment requires a formal hosting assessment. Relevant frameworks may include:

- PiTuKri for government cloud-service security;
- Katakri where nationally classified information is processed;
- agency security architecture;
- data residency and international-transfer controls;
- administrative and support-access controls; and
- continuity without cloud connectivity.

EU-region hosting alone is not sufficient evidence of compliance.

### 3.13 Procurement and processor contracts

Public procurement, GDPR processor duties, security requirements, AI Act evidence access, service continuity, and supplier exit must be addressed contractually.

The system must not depend on provider terms that allow:

- training on emergency or patient data;
- unnotified model changes;
- uncontrolled international processing;
- inaccessible audit evidence; or
- deletion that conflicts with statutory retention.

### 3.14 Workforce consultation

The system changes operator, dispatcher, supervisor, quality, and administrative work.

The Co-operation Act 1333/2021 and applicable employment arrangements require assessment of:

- change negotiations;
- continuous workforce dialogue;
- training;
- monitoring;
- workload;
- operator accountability;
- automation bias; and
- use of AI interaction data in employee performance decisions.

### 3.15 Clinical safety and post-market operation

The solution requires lifecycle clinical and operational safety governance, not only pre-release testing.

This includes:

- hazard management;
- representative validation;
- operator usability;
- language validation;
- protocol-change assessment;
- model and data drift monitoring;
- serious-incident reporting;
- corrective action;
- rollback; and
- post-market monitoring.

## 4. Mandatory applicability decisions

The following decisions must be signed before a live-data pilot:

| ID | Decision | Required approvers |
|---|---|---|
| DEC-01 | Confirm AI Act Annex III classification and provider/deployer roles | Legal, AI governance, executive sponsor |
| DEC-02 | Determine whether the Article 6 narrow exception is relevant; document why it does or does not apply | Legal, AI governance |
| DEC-03 | Determine whether any component is a client information system under Act 703/2023 | Clinical IT, legal, Kanta specialist |
| DEC-04 | Determine Kanta, Astori, interoperability, testing, and certification obligations | Clinical IT, Kanta specialist |
| DEC-05 | Determine MDR qualification and classification | Clinical safety, Fimea/MDR specialist |
| DEC-06 | Determine controller, joint-controller, processor, and recipient roles for every data flow | DPO, legal |
| DEC-07 | Determine the lawful basis for every processing purpose | DPO, legal, statutory owner |
| DEC-08 | Approve the statutory records and retention model | Records management, legal, DPO |
| DEC-09 | Determine NIS2 entity classification and competent authority | CISO, legal, Traficom liaison |
| DEC-10 | Approve cloud classification, PiTuKri scope, residency, and support-access model | CISO, agency security authority |
| DEC-11 | Determine Findata or controller permit route for every secondary-use dataset | DPO, research/data governance |
| DEC-12 | Determine whether Chapter 6a automated-decision rules apply to each automated workflow | Legal, information management |

## 5. Solution requirements

Priority definitions:

- **P0:** Required before any live-data pilot.
- **P1:** Required before controlled operational use.
- **P2:** Required before full production or when the stated condition is triggered.

### 5.1 Governance and accountability

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| GOV-001 | The organisation shall maintain an approved intended-use statement covering users, affected persons, allowed decisions, prohibited uses, and autonomy levels. | P0 | Signed intended-use document |
| GOV-002 | Every component shall have a named business owner, technical owner, data owner, risk owner, and human-oversight owner. | P0 | Approved RACI |
| GOV-003 | Provider, deployer, importer, distributor, and operator roles under the AI Act shall be documented. | P0 | Legal classification record |
| GOV-004 | The system shall maintain an AI Act Annex III classification decision and applicability rationale. | P0 | Signed classification assessment |
| GOV-005 | A Fundamental Rights Impact Assessment shall be completed and approved before public-sector operational deployment. | P0 | Approved FRIA |
| GOV-006 | A lifecycle AI risk-management system shall identify, assess, mitigate, test, and monitor foreseeable risks and misuse. | P0 | Risk-management plan and register |
| GOV-007 | The provider shall maintain a quality-management system appropriate to high-risk AI obligations. | P1 | Approved QMS and audit records |
| GOV-008 | Material changes to models, prompts, protocols, rules, integrations, or intended purpose shall trigger documented reassessment. | P1 | Change-classification procedure |
| GOV-009 | A governance board shall approve progression from POC to live pilot, controlled pilot, and production. | P0 | Signed stage-gate decisions |
| GOV-010 | The system shall publish and maintain clear contact routes for complaints, rights requests, and safety concerns. | P1 | Public and workforce contact process |

### 5.2 Privacy and data protection

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| PRIV-001 | A GDPR Article 35 DPIA shall cover all live-data processing, models, integrations, affected persons, and data categories. | P0 | Approved DPIA |
| PRIV-002 | Each processing purpose shall have a documented Article 6 and, where applicable, Article 9 legal basis. | P0 | Processing-purpose register |
| PRIV-003 | Controller, joint-controller, processor, subprocessor, recipient, and independent-controller roles shall be documented per data flow. | P0 | Data-flow responsibility matrix |
| PRIV-004 | The system shall process only data demonstrably necessary for the statutory emergency or healthcare purpose. | P0 | Data-minimisation assessment |
| PRIV-005 | Caller, patient, bystander, staff, and third-party data shall be separately identified in the data model. | P0 | Data inventory and schema |
| PRIV-006 | The system shall provide approved privacy information without delaying emergency assistance. | P1 | Approved notices and call-channel design |
| PRIV-007 | Data-subject rights, lawful restrictions, correction, access, and complaint procedures shall be documented. | P1 | Rights-handling procedure |
| PRIV-008 | No provider shall use operational data for model training unless an independently approved lawful purpose and permit exist. | P0 | Contract terms and technical enforcement |
| PRIV-009 | Personal data shall not be included in non-essential telemetry, development logs, analytics, or support tickets. | P0 | Telemetry review and automated tests |
| PRIV-010 | International transfers and remote access outside the EEA shall be assessed and controlled. | P0 | Transfer-impact assessment |
| PRIV-011 | Retention shall be enforced separately for recordings, transcripts, records, audit logs, model inputs, and evaluation evidence. | P0 | Approved retention schedule and deletion tests |
| PRIV-012 | Data used for development and evaluation shall be synthetic, anonymised, or processed under an approved legal and permit route. | P0 | Dataset approval record |

### 5.3 Records, evidence, and traceability

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| REC-001 | Production session state shall use a durable event store rather than process memory. | P0 | Architecture and recovery test |
| REC-002 | Audit events shall be append-only and tamper-evident. | P0 | Integrity-control test |
| REC-003 | Every AI output shall identify model, prompt, rule, retrieval index, protocol, and configuration versions. | P0 | Reconstructed scenario evidence |
| REC-004 | The system shall distinguish caller statements, operator entries, external-system facts, AI inference, and confirmed records. | P0 | Schema and UI verification |
| REC-005 | The original audio and original-language transcript shall be preserved according to the approved records model. | P0 | Retention and retrieval test |
| REC-006 | Corrections shall preserve the original value, correction, actor, reason, and timestamp. | P0 | Correction-history test |
| REC-007 | Dispatch approvals shall be bound to a strongly authenticated human identity and trusted timestamp. | P0 | Non-repudiation test |
| REC-008 | The system shall reconstruct what information and recommendations the user saw at each decision point. | P1 | Audit replay test |
| REC-009 | Statutory records, technical logs, security logs, and analytics shall be classified and retained independently. | P0 | Records-classification matrix |
| REC-010 | Evidence exports shall enforce secrecy, purpose, authorisation, and legal-hold requirements. | P1 | Export authorisation test |

### 5.4 Identity and access control

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| IAM-001 | Production access shall use an approved workforce identity provider and strong authentication. | P0 | Identity architecture and access test |
| IAM-002 | Caller, operator, dispatcher, supervisor, evaluator, protocol owner, administrator, and auditor privileges shall be separated. | P0 | Role-permission matrix |
| IAM-003 | Only authorised operators, dispatchers, and supervisors shall approve dispatch proposals. | P0 | Server-side negative and positive tests |
| IAM-004 | Privileged administration shall use privileged access management, time-bound elevation, and independent logging. | P0 | PAM test and access review |
| IAM-005 | Service-to-service access shall use managed workload identities rather than shared secrets where possible. | P0 | Workload-identity inventory |
| IAM-006 | Access shall be revoked promptly when employment or duties change. | P1 | Joiner-mover-leaver test |
| IAM-007 | Access rights shall be reviewed periodically by the accountable information owner. | P1 | Access-review records |
| IAM-008 | Break-glass access shall be time-limited, alerted, reviewed, and unable to conceal its audit record. | P1 | Break-glass exercise |

### 5.5 Human oversight and operational authority

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| HUM-001 | AI shall not execute emergency dispatch or clinical disposition autonomously. | P0 | Architectural enforcement tests |
| HUM-002 | Human decision-makers shall receive sufficient information, uncertainty, source evidence, and alternatives. | P0 | Usability and human-factors study |
| HUM-003 | Users shall be able to reject or override recommendations without disabling auditability. | P0 | Override workflow test |
| HUM-004 | The system shall require an explicit action rather than treating silence or timeout as approval. | P0 | Negative approval tests |
| HUM-005 | Human-oversight personnel shall be trained and assessed as competent for their assigned role. | P1 | Training and competency records |
| HUM-006 | Operator performance assessment shall not penalise justified AI rejection or fallback use. | P1 | Approved workforce policy |
| HUM-007 | Interfaces shall be evaluated for automation bias, alert fatigue, anchoring, and excessive cognitive load. | P1 | Human-factors evaluation |
| HUM-008 | Supervisors shall be able to suspend AI assistance by centre, capability, model, protocol version, or language. | P1 | Kill-switch exercise |

### 5.6 Health client data and Kanta

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| HLT-001 | Every hospital-facing component shall have an approved classification under Act 703/2023. | P0 | Legal classification decision |
| HLT-002 | Applicable Kanta category, registration, interoperability, testing, and certification obligations shall be documented. | P0 | Kanta compliance plan |
| HLT-003 | Client and patient-data access, modification, and disclosure shall be logged according to applicable healthcare requirements. | P0 | Access/disclosure log tests |
| HLT-004 | A required self-monitoring plan shall cover AI components, integrations, access control, continuity, and incident handling. | P1 | Approved self-monitoring plan |
| HLT-005 | Patient-record exports shall use approved structured formats and preserve provenance. | P1 | Interoperability conformance test |
| HLT-006 | Unconfirmed AI inference shall never be silently written as a confirmed patient fact. | P0 | Schema and integration negative tests |
| HLT-007 | Record correction and reconciliation between ERC and hospital systems shall be defined. | P1 | Reconciliation procedure |
| HLT-008 | Kanta or patient-system integration shall remain disabled until all required testing and certification are complete. | P0 | Deployment gate |

### 5.7 Medical-device and clinical safety

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| MED-001 | The intended medical purpose shall be documented and reviewed for MDR qualification. | P0 | Signed qualification assessment |
| MED-002 | If qualified as medical-device software, the system shall be classified and follow the applicable conformity route. | P1 | MDR classification and conformity plan |
| MED-003 | Clinical claims shall be limited to evidence supported by representative validation. | P0 | Claims-to-evidence matrix |
| MED-004 | A clinical safety owner shall maintain a clinical hazard log and safety case. | P0 | Safety case and hazard log |
| MED-005 | Validation shall include representative ages, conditions, severity levels, communication impairments, and rare critical events. | P0 | Approved validation protocol |
| MED-006 | Protocol owners shall approve every operational protocol version and effective date. | P0 | Signed protocol release |
| MED-007 | Conflicting, expired, or missing protocols shall fail to human review. | P0 | Conflict and expiry tests |
| MED-008 | Clinical performance shall be monitored by pathway and affected population after deployment. | P1 | Clinical monitoring dashboard |
| MED-009 | The system shall define clinical stop criteria and immediate rollback procedures. | P1 | Stop/rollback exercise |
| MED-010 | MDR vigilance and post-market clinical follow-up shall be implemented when applicable. | P2 | PMCF and vigilance plan |

### 5.8 AI quality, data, and model management

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| AIQ-001 | Training, validation, and test datasets shall have documented provenance, purpose, quality, representativeness, and permitted use. | P0 | Dataset documentation |
| AIQ-002 | Held-out safety-critical test sets shall be protected from development leakage. | P0 | Dataset separation controls |
| AIQ-003 | Accuracy, false-negative, escalation, and confidence thresholds shall be approved by scenario and language. | P0 | Threshold approval record |
| AIQ-004 | The system shall not present unsupported model-generated confidence as a calibrated probability. | P0 | UI and API verification |
| AIQ-005 | Model, prompt, and retrieval changes shall require regression evaluation before release. | P0 | Automated release gate |
| AIQ-006 | Provider model changes shall be blocked or evaluated before production activation. | P1 | Provider change-control test |
| AIQ-007 | Drift shall be monitored for audio conditions, languages, incident classes, locations, protocols, and user behaviour. | P1 | Drift-monitoring plan |
| AIQ-008 | Production evaluation shall report performance separately for legally and operationally relevant groups. | P1 | Fairness and quality report |
| AIQ-009 | Adversarial testing shall cover prompt injection, tool manipulation, data exfiltration, and unsafe caller instructions. | P0 | Red-team report |
| AIQ-010 | The organisation shall maintain a tested model rollback and substitution process. | P1 | Rollback exercise |

### 5.9 Language, translation, and accessibility

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| LNG-001 | Finnish and Swedish service quality and escalation shall meet approved service requirements. | P0 | Bilingual acceptance results |
| LNG-002 | Sámi-language obligations shall be mapped by geography, service, and emergency channel. | P0 | Approved Sámi service plan |
| LNG-003 | Unsupported or insufficiently validated languages shall escalate to qualified human assistance. | P0 | Language fallback tests |
| LNG-004 | The original utterance and translated content shall remain visibly and technically linked. | P0 | Provenance test |
| LNG-005 | Critical translation differences shall be detectable, correctable, and audited. | P0 | Critical-fact translation tests |
| LNG-006 | Production language claims shall require statistically adequate, expert-reviewed evidence. | P1 | Claim approval package |
| ACC-001 | Operator and supervisor interfaces shall conform to applicable EN 301 549 and WCAG requirements. | P0 | Independent accessibility audit |
| ACC-002 | Keyboard, screen-reader, colour, magnification, and cognitive-load testing shall be completed. | P0 | Accessibility test report |
| ACC-003 | Emergency channels shall preserve equivalent access through applicable text, RTT, relay, and video mechanisms. | P1 | Channel-equivalence assessment |
| ACC-004 | Accessibility feedback, response, remediation, and statement processes shall be implemented. | P1 | Published process and exercise |

### 5.10 Cybersecurity and resilience

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| SEC-001 | The organisation shall confirm entity classification and obligations under Cybersecurity Act 124/2025. | P0 | Legal/security classification |
| SEC-002 | A cybersecurity risk-management plan shall cover application, model, data, identity, network, cloud, and supply chain. | P0 | Approved security plan |
| SEC-003 | Security monitoring shall detect unauthorised access, unusual dispatch activity, exfiltration, model abuse, and provider failure. | P0 | Detection and response tests |
| SEC-004 | Vulnerabilities shall be inventoried, prioritised, remediated, and reported under approved SLAs. | P0 | Vulnerability-management evidence |
| SEC-005 | Software and model supply-chain components shall be inventoried and integrity checked. | P0 | SBOM/model inventory |
| SEC-006 | Significant-incident workflows shall support applicable 24-hour, 72-hour, and one-month reporting deadlines. | P0 | Incident-reporting exercise |
| SEC-007 | The system shall operate safely during AI, translation, geocoding, dispatch-adapter, network, and cloud failures. | P0 | Failure-injection test report |
| SEC-008 | Manual operations shall remain available without requiring the failed AI service. | P0 | Centre exercise |
| SEC-009 | Backup, restore, multi-zone, regional failure, and ransomware recovery shall be tested. | P1 | Recovery exercise |
| SEC-010 | Production shall undergo independent penetration testing and emergency-workflow red teaming. | P1 | Independent test report |

### 5.11 Cloud, residency, and classified information

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| CLD-001 | The Azure architecture shall undergo an approved PiTuKri assessment before live ERC or patient data is used. | P0 | Signed cloud assessment |
| CLD-002 | Katakri applicability shall be assessed for nationally classified information. | P0 | Classification decision |
| CLD-003 | Data, backups, logs, telemetry, model calls, and support access locations shall be documented. | P0 | Data-location register |
| CLD-004 | Data residency and failover shall use approved regions and configurations. | P0 | Deployment policy test |
| CLD-005 | Encryption keys, rotation, recovery, and administrative access shall follow approved government policy. | P0 | Key-management evidence |
| CLD-006 | Private networking and egress restrictions shall prevent unauthorised external access. | P0 | Network-control test |
| CLD-007 | Remote support access shall be approved, time-limited, monitored, and recorded. | P1 | Support-access exercise |
| CLD-008 | The service shall have a tested provider-exit, data-return, deletion, and continuity plan. | P1 | Exit exercise |

### 5.12 Integrations and interoperability

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| INT-001 | Every production integration shall have a documented owner, purpose, data contract, security classification, and failure behaviour. | P0 | Interface register |
| INT-002 | No AI component shall call a live dispatch-execution endpoint directly. | P0 | Network and API enforcement tests |
| INT-003 | Dispatch execution shall require a separate human-authorised operational command. | P0 | End-to-end dispatch test |
| INT-004 | Inputs and outputs shall be schema validated and reject unknown or unsafe fields. | P0 | Contract tests |
| INT-005 | Integration failures shall not produce success-shaped or stale operational output. | P0 | Failure tests |
| INT-006 | Caller location shall preserve authoritative source, age, precision, and uncertainty. | P0 | Location provenance tests |
| INT-007 | Clinical and operational systems shall reconcile duplicate, delayed, corrected, and conflicting messages. | P1 | Reconciliation tests |
| INT-008 | All interface versions shall be backward compatible or deployed through an approved migration. | P1 | Compatibility evidence |

### 5.13 Secondary use and development data

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| DATA-001 | Every dataset shall be classified as primary use, secondary use, synthetic, anonymised, pseudonymised, or personal data. | P0 | Dataset register |
| DATA-002 | The applicable Findata or data-controller permit route shall be approved before secondary use begins. | P0 | Permit or legal decision |
| DATA-003 | Data shall be processed only in the environment and format authorised by the permit. | P0 | Environment-control evidence |
| DATA-004 | Development and research teams shall not receive direct access to operational production data by default. | P0 | Access-control test |
| DATA-005 | Dataset linkage, extraction, deletion, and result-export rules shall follow permit conditions. | P0 | Permit compliance review |
| DATA-006 | Synthetic data shall be assessed for re-identification risk when derived from real records. | P1 | Synthetic-data risk assessment |

### 5.14 Public records and information management

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| PUB-001 | The authority information-management model shall include the AI system, records, interfaces, risks, and responsibilities. | P0 | Updated information-management model |
| PUB-002 | AI prompts, outputs, logs, evaluations, and decisions shall be classified as authority records or non-records with legal rationale. | P0 | Records-classification decision |
| PUB-003 | Secrecy, disclosure, redaction, and information-request procedures shall cover AI-generated material. | P1 | Information-request exercise |
| PUB-004 | Chapter 6a automated-decision applicability shall be assessed and required adoption decisions and processing rules published. | P0 | Legal assessment and publication |
| PUB-005 | Interoperability and lifecycle requirements shall be documented before system adoption. | P0 | Information-management approval |

### 5.15 Procurement and supplier management

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| SUP-001 | Every personal-data processor shall have a GDPR Article 28-compliant agreement. | P0 | Executed processor agreements |
| SUP-002 | Subprocessors, locations, purposes, and change-notification rules shall be contractually controlled. | P0 | Subprocessor register and contracts |
| SUP-003 | Suppliers shall provide documentation and evidence needed for AI Act, MDR, security, and audit obligations. | P0 | Contractual evidence clauses |
| SUP-004 | Contracts shall prohibit training on operational data without explicit written authorisation. | P0 | Executed contract clause |
| SUP-005 | Suppliers shall notify the authority of material model, service, security, and subprocessor changes. | P1 | Change-notification clause |
| SUP-006 | Contracts shall define incident notification, cooperation, evidence preservation, and regulatory support. | P0 | Incident-support clauses |
| SUP-007 | Availability, latency, fallback, recovery, and data-loss commitments shall match emergency-service requirements. | P1 | Service-level agreement |
| SUP-008 | The authority shall retain audit, portability, deletion, termination, and transition rights. | P1 | Exit and audit clauses |
| SUP-009 | Supplier dependency and concentration risk shall be assessed. | P1 | Supply-chain risk assessment |

### 5.16 Workforce, training, and organisational change

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| WRK-001 | Applicable co-operation and change-negotiation requirements shall be completed before operational introduction. | P0 | Consultation record |
| WRK-002 | Operators, dispatchers, supervisors, quality staff, and administrators shall receive role-specific training. | P0 | Training curriculum and completion |
| WRK-003 | Training shall include limitations, fallback, automation bias, escalation, evidence, privacy, and security. | P0 | Competency assessment |
| WRK-004 | The organisation shall monitor workload, cognitive load, well-being, and unintended role change. | P1 | Workforce monitoring plan |
| WRK-005 | Workforce representatives shall participate in usability, monitoring, and performance-policy design. | P1 | Participation evidence |
| WRK-006 | AI interaction data shall not be repurposed for employee performance management without a separate lawful and consulted policy. | P0 | Approved workforce data policy |

### 5.17 Post-market monitoring and incident response

| ID | Requirement | Priority | Acceptance evidence |
|---|---|---:|---|
| MON-001 | A post-market monitoring plan shall define safety, quality, fairness, security, clinical, and operational indicators. | P1 | Approved monitoring plan |
| MON-002 | Serious AI, clinical, privacy, and cybersecurity incidents shall have coordinated reporting and investigation procedures. | P0 | Integrated incident plan |
| MON-003 | Monitoring shall identify model, language, protocol, population, operator, centre, and environmental drift. | P1 | Operational dashboards and alerts |
| MON-004 | Corrective and preventive actions shall have owners, deadlines, verification, and closure evidence. | P1 | CAPA records |
| MON-005 | The authority shall define thresholds for suspension, rollback, language withdrawal, and manual-only operation. | P0 | Approved stop thresholds |
| MON-006 | Safety and quality trends shall be reviewed by a multidisciplinary governance board. | P1 | Review minutes |
| MON-007 | Affected users shall be notified when incidents or corrections require operational action. | P1 | Notification procedure |

## 6. Mandatory validation programme

The production validation programme shall include:

### Functional validation

- all approved emergency protocols;
- every supported integration;
- dispatch eligibility and approval;
- incident-record generation;
- non-urgent containment and escalation;
- manual fallback;
- correction and conflict handling; and
- records export.

### Safety validation

- missed emergency indicators;
- incorrect urgency downgrades;
- wrong location;
- unavailable or unsuitable resources;
- harmful protocol guidance;
- delayed recommendations;
- stale data;
- conflicting records;
- unsupported language;
- prompt injection;
- provider outage; and
- complete cloud or network outage.

### Clinical validation

- cardiac;
- stroke;
- respiratory;
- trauma and falls;
- poisoning;
- paediatric emergencies;
- pregnancy;
- mental health;
- violence and safeguarding;
- fire and hazardous exposure;
- impaired or unconscious callers;
- multiple casualties; and
- rare, high-severity events.

### Language and accessibility validation

- Finnish;
- Swedish;
- legally required Sámi service;
- every claimed additional language;
- dialects;
- code-switching;
- speech impairment;
- whispering and slurred speech;
- background noise;
- real-time text;
- assistive technology; and
- alternative emergency channels.

### Security validation

- identity and privilege abuse;
- caller prompt injection;
- malicious audio;
- tool manipulation;
- data exfiltration;
- replay and forged approval;
- model or protocol tampering;
- supply-chain compromise;
- ransomware;
- denial of service;
- provider outage; and
- recovery from backup.

## 7. Stage gates

### Gate A: Remain synthetic POC

Permitted only while:

- all data is synthetic;
- no real emergency call is processed;
- no patient system is connected;
- no live dispatch endpoint exists;
- no clinical claim is made; and
- every business metric is labelled synthetic.

### Gate B: Live-data pilot approval

Requires at minimum:

- DEC-01 through DEC-12 completed as applicable;
- approved DPIA and FRIA;
- durable and tamper-evident records;
- enterprise identity;
- approved retention and secrecy model;
- NIS2 and incident-response readiness;
- approved cloud assessment;
- clinical safety case;
- live-data legal basis;
- approved pilot protocol;
- trained users;
- independent security testing; and
- formal stage-gate approval.

### Gate C: Controlled operational pilot

Additionally requires:

- applicable Kanta and client-system compliance;
- applicable MDR conformity progress;
- approved supplier contracts;
- representative validation;
- operational monitoring;
- regulator notification or engagement where required;
- workforce consultation;
- continuity exercises; and
- stop and rollback criteria.

### Gate D: Production

Additionally requires:

- completed AI Act conformity obligations;
- applicable CE marking and MDR obligations;
- Kanta certification where applicable;
- production service levels;
- completed accessibility and language validation;
- post-market monitoring;
- serious-incident reporting;
- supplier exit and continuity;
- independent audit; and
- executive authorisation.

## 8. Required compliance deliverables

1. Intended-use and prohibited-use statement.
2. AI Act classification assessment.
3. Provider/deployer responsibility matrix.
4. Fundamental Rights Impact Assessment.
5. GDPR DPIA.
6. Record of processing activities update.
7. Controller and processor responsibility map.
8. Statutory records and retention schedule.
9. Client Data Act and Kanta applicability assessment.
10. MDR qualification and classification assessment.
11. Clinical safety case and hazard log.
12. AI risk-management file.
13. AI technical documentation.
14. Quality-management system.
15. Data and model documentation.
16. Cybersecurity and NIS2 compliance plan.
17. PiTuKri and, where applicable, Katakri assessment.
18. Identity and access-control design.
19. Accessibility conformance report.
20. Language-service compliance plan.
21. Findata and secondary-use decision records.
22. Information-management-model update.
23. Automated-decision applicability assessment.
24. Supplier and processor contract package.
25. Workforce consultation and training evidence.
26. Validation and independent test reports.
27. Post-market monitoring plan.
28. Integrated regulatory incident-response plan.
29. Business continuity and disaster-recovery evidence.
30. Production go-live authorisation.

## 9. Open compliance questions

The following remain unresolved and must not be assumed:

1. Which organisation is the AI Act provider?
2. Is the Emergency Response Centre, hospital, or wellbeing services county the deployer for each component?
3. Is the hospital pre-alert component a client information system under Act 703/2023?
4. Which Kanta category and certification route applies?
5. Does Triage Guidance have an intended medical purpose under MDR?
6. Which AI Act conformity and market-surveillance authority leads if MDR also applies?
7. Which records and logs fall under the ERC statutory retention rule?
8. Which logs are authority records under the Openness Act?
9. Does non-urgent automation fall under Chapter 6a automated-decision rules?
10. What Sámi service is legally required for each deployment location and channel?
11. Is any processed information nationally classified, triggering Katakri?
12. Which real datasets require Findata or controller-issued permits after the 2026 amendments?
13. Which Azure support, telemetry, model, and failover paths cross Finland or the EEA?
14. What clinical safety governance structure will the operating organisations adopt?
15. Which production metrics and thresholds require regulator approval?

## 10. Authoritative source register

| Area | Source |
|---|---|
| EU AI Act | [Regulation (EU) 2024/1689](https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng) |
| GDPR | [Regulation (EU) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng) |
| Medical devices | [Regulation (EU) 2017/745](https://eur-lex.europa.eu/eli/reg/2017/745/oj/eng) |
| Emergency Response Centre | [Act 692/2010](https://www.finlex.fi/fi/lainsaadanto/2010/692) |
| Health and social-care client data | [Act 703/2023](https://www.finlex.fi/fi/lainsaadanto/2023/703) |
| Secondary use | [Findata legislation guidance](https://findata.fi/en/services-and-instructions/legislation/) |
| Cybersecurity/NIS2 | [Cybersecurity Act 124/2025](https://www.finlex.fi/fi/lainsaadanto/2025/124) |
| Public information management | [Information Management Act 906/2019](https://www.finlex.fi/fi/lainsaadanto/2019/906) |
| Digital accessibility | [Act 306/2019](https://www.finlex.fi/fi/lainsaadanto/2019/306) |
| Finnish and Swedish language rights | [Language Act 423/2003](https://www.finlex.fi/fi/lainsaadanto/2003/423) |
| Sámi language rights | [Sámi Language Act 1086/2003](https://www.finlex.fi/fi/lainsaadanto/2003/1086) |
| Workforce co-operation | [Co-operation Act 1333/2021](https://www.finlex.fi/fi/lainsaadanto/2021/1333) |
| Government openness and secrecy | [Act 621/1999](https://www.finlex.fi/fi/lainsaadanto/1999/621) |

## 11. Compliance finish line

The solution is not ready for production merely when it works technically.

The compliance finish line is reached only when:

- all applicability decisions are signed;
- all P0 and P1 requirements applicable to the deployment pass;
- every legal, security, clinical, accessibility, and language control has evidence;
- required conformity, certification, permits, and registrations are complete;
- users are trained and competent;
- operational monitoring and regulatory reporting are active;
- independent reviews identify no unresolved production blocker; and
- accountable executives formally authorise operational use.
