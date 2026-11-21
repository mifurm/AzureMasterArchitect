/**
 * The control inventory behind the AI Act evidence pack: what each article asks for, what the repository
 * does about it, where the evidence lives and what is still missing. It is data, not prose in a template,
 * so the generator can count it, check every cited path and downgrade a status from live facts.
 *
 * Status legend (see `statusLegend`): "implemented" means a control exists in code and is exercised by
 * automated tests on synthetic data. It is never a claim of conformity.
 */
import { sources } from "../core/baseline.js";
import type { SourceRef } from "../core/provenance.js";

export type ArticleNumber = "9" | "10" | "11" | "12" | "13" | "14" | "15" | "26" | "27";
export type ControlStatus = "implemented" | "partially" | "not-started";
export type EvidenceKind = "code" | "test" | "doc" | "config" | "script";

export interface EvidenceRef {
  /** Repository-relative path. A test fails if it does not exist. */
  path: string;
  kind: EvidenceKind;
  note: string;
}

export type LiveCheckId =
  | "mode-simulation" | "evaluation-scenarios" | "evaluation-data-mode" | "version-reported" | "audit-coverage"
  | "evaluation-limitations" | "human-approval-enforced" | "health-ok" | "circuits-closed" | "safety-pass-rate";

export interface ArticleDefinition {
  article: ArticleNumber;
  title: string;
  /** Who carries the obligation under the Act. */
  addressee: "provider" | "deployer";
  requirement: string;
  control: string;
  evidence: EvidenceRef[];
  liveChecks: LiveCheckId[];
  status: ControlStatus;
  gaps: string[];
}

export const statusLegend: Readonly<Record<ControlStatus, string>> = {
  implemented: "A control exists in code and is exercised by automated tests on synthetic data. Gaps remain; this is not a conformity claim.",
  partially: "Some elements of the article have a control; material elements do not (see the gaps).",
  "not-started": "No control or document in the repository addresses the article beyond the requirement itself."
};

export const articles: readonly ArticleDefinition[] = [
  {
    article: "9", title: "Risk management system", addressee: "provider",
    requirement: "A continuous, documented risk management process across the lifecycle: identify and analyse known and foreseeable risks to health, safety and fundamental rights, including misuse; adopt targeted measures so that residual risk is acceptable; test against predefined metrics; give particular attention to vulnerable groups.",
    control: "A control register and threat model name the hazards of a synthetic 112 assistant and the control for each. Scored scenarios replay the safety gates, and fault-injection tests exercise the failure of a dependency.",
    evidence: [
      { path: "docs/assurance-register.md", kind: "doc", note: "Control register, privacy notes, threat model and acceptance blockers." },
      { path: "docs/regulatory-requirements.md", kind: "doc", note: "Requirements GOV-006 and MED-004, the validation programme (section 6) and the stage gates (section 7)." },
      { path: "src/server/domain/evaluation.ts", kind: "code", note: "Replays each synthetic scenario against the safety gates: human approval, escalation and audit validity." },
      { path: "src/server/domain/evaluation.test.ts", kind: "test", note: "Fixes the evaluation contract, including the prompt-injection and timeout scenarios." },
      { path: "src/server/data/scenarios.ts", kind: "code", note: "The scored synthetic scenarios: prompt injection, unsupported language, no suitable unit and provider timeout among them." },
      { path: "src/server/chaos.test.ts", kind: "test", note: "A failing dependency opens its circuit and the rest of the application stays responsive." }
    ],
    liveChecks: ["mode-simulation", "evaluation-scenarios"],
    status: "partially",
    gaps: [
      "No approved AI risk-management plan or hazard log: GOV-006 and MED-004 are open P0 requirements.",
      "No named risk owner has accepted residual risk.",
      "Testing uses synthetic scenarios only: no representative data and no predefined probabilistic thresholds (AIQ-003).",
      "Risks to children and other vulnerable groups, and foreseeable misuse by operators, are not analysed.",
      "There is no operation, so no post-market data feeds the risk process."
    ]
  },
  {
    article: "10", title: "Data and data governance", addressee: "provider",
    requirement: "Training, validation and testing data must come from documented governance practices: origin, preparation, assumptions, suitability and examination for bias; data must be relevant, sufficiently representative and as error-free as possible for the intended purpose and the persons it affects.",
    control: "Only synthetic data is accepted, enforced at start-up and per live session. Every dataset states its provenance and limits, and results are reported per language with a limited-evidence status.",
    evidence: [
      { path: "src/server/data/scenarios.ts", kind: "code", note: "Fourteen synthetic scored scenarios in Finnish, Swedish, English, Russian, Arabic, Sámi and an unsupported language." },
      { path: "src/server/data/expanded-scenarios.ts", kind: "code", note: "One thousand derived multi-turn examples, explicitly unvalidated." },
      { path: "src/server/data/expanded-scenarios.test.ts", kind: "test", note: "Unique ids, language distribution, source-linked facts and human-review endings." },
      { path: "src/shared/ministry/core/languages.ts", kind: "code", note: "Per-language support table; Northern Sámi is not offered by Azure Speech or Translator." },
      { path: "src/server/app.ts", kind: "code", note: "Refuses to start unless POC_DATA_MODE is synthetic-only; live sessions need an explicit synthetic declaration." },
      { path: "src/server/live-api.test.ts", kind: "test", note: "Live creation requires the synthetic-only declaration." },
      { path: "docs/implementation-evidence.md", kind: "doc", note: "States that the expanded examples and their translations are unvalidated drafts." }
    ],
    liveChecks: ["evaluation-data-mode"],
    status: "partially",
    gaps: [
      "No independently adjudicated, expert-reviewed Finnish or Swedish emergency-audio test set; the expanded examples are model-derived and unvalidated.",
      "Northern Sámi has no speech or translation support; the safe design is immediate routing to a human interpreter.",
      "No bias examination on real call populations, accents, dialects or speech impairments.",
      "The speech and language models are pretrained third-party services; their training-data governance is outside this repository.",
      "Dataset documentation (origin, preparation, assumptions) is partial and not a formal data-governance record."
    ]
  },
  {
    article: "11", title: "Technical documentation", addressee: "provider",
    requirement: "Technical documentation drawn up before the system is placed on the market or put into service, kept up to date, and sufficient to show compliance to the authorities, with at least the elements of Annex IV.",
    control: "Documentation lives next to the code and tests it describes. This generator assembles an article-by-article dossier with file-level references and a test that fails when a cited file is missing.",
    evidence: [
      { path: "README.md", kind: "doc", note: "System overview, architecture, operation and production gaps." },
      { path: "docs/implementation-evidence.md", kind: "doc", note: "Actors, traceability table and evidence limitations." },
      { path: "docs/regulatory-requirements.md", kind: "doc", note: "Compliance baseline, mandatory decisions and the required deliverables." },
      { path: "docs/resilience-scale-roadmap.md", kind: "doc", note: "Implementation record with file references; item 17 asks for this generator." },
      { path: "PPT/112.md", kind: "doc", note: "Solution architecture, evaluation approach and phased delivery." },
      { path: "infra/main.bicep", kind: "config", note: "Azure deployment definition." },
      { path: "src/shared/ministry/assurance/evidence-pack.ts", kind: "code", note: "This generator." },
      { path: "src/shared/ministry/assurance/evidence-pack.test.ts", kind: "test", note: "Fails if the dossier cites a file that does not exist." }
    ],
    liveChecks: ["version-reported"],
    status: "partially",
    gaps: [
      "No Annex IV-complete technical file: design specifications, validation and testing reports and the model providers' documentation are not assembled.",
      "The dossier is built from a hand-maintained control inventory; it does not yet read test results or coverage from CI.",
      "No change log that classifies modifications as substantial (GOV-008).",
      "Documentation is in English; Finnish and Swedish versions for the authorities are not prepared."
    ]
  },
  {
    article: "12", title: "Record-keeping", addressee: "provider",
    requirement: "High-risk systems must technically allow automatic recording of events over their lifetime, so that risk situations can be identified, post-market monitoring supported and operation monitored by the deployer.",
    control: "Every decision, edit and agent output is an append-only audit event with actor, action, detail, level and evidence. Events are hash-linked per session and the chain can be verified on demand.",
    evidence: [
      { path: "src/server/data/audit-integrity.ts", kind: "code", note: "SHA-256 hash chain over a session's audit events; any edit, reorder or deletion changes the head." },
      { path: "src/server/data/audit-integrity.test.ts", kind: "test", note: "Chain construction, extension and tamper detection." },
      { path: "src/server/data/session-store.ts", kind: "code", note: "Session state and appended audit events commit in one transaction; verifyIntegrity recomputes the chain." },
      { path: "src/server/data/session-store.test.ts", kind: "test", note: "Direct-database tamper detection and rollback." },
      { path: "src/server/data/documentdb-store.test.ts", kind: "test", note: "The same tamper detection on the DocumentDB-compatible store." },
      { path: "src/server/app.ts", kind: "code", note: "GET /api/sessions/:id/audit/verify exposes the integrity check." },
      { path: "src/shared/types.ts", kind: "code", note: "AuditEvent: id, timestamp, actor, action, detail, level and evidence." },
      { path: "src/server/domain/operational-incidents.ts", kind: "code", note: "Incident register with 24-hour, 72-hour and one-month milestone timers, held in memory." }
    ],
    liveChecks: ["audit-coverage"],
    status: "implemented",
    gaps: [
      "Tamper-evident, not write-once storage and not legal non-repudiation.",
      "No log retention schedule; a deployer must keep the logs for at least six months (Article 26(6)) and the statutory record rules apply.",
      "Audit events do not yet identify the model, prompt, protocol and configuration versions behind an AI output (REC-003).",
      "No enterprise identity: actors are simulated roles unless AUTH_REQUIRE is enabled.",
      "The incident register is in memory and loses its history on restart."
    ]
  },
  {
    article: "13", title: "Transparency and information to deployers", addressee: "provider",
    requirement: "The system must be transparent enough for deployers to interpret its output and use it appropriately, and come with instructions for use: purpose, accuracy metrics, known risk circumstances, performance for specific groups, oversight measures, logging and maintenance (Article 13(3)).",
    control: "Operators see what the system heard, how sure it is, where each suggestion comes from and which protocol version produced it. The evaluation report states its own limitations.",
    evidence: [
      { path: "src/shared/types.ts", kind: "code", note: "Facts carry confidence, status, assertion and source line; guidance carries protocol version, citation and approval." },
      { path: "src/server/domain/protocols.ts", kind: "code", note: "Versioned, owner-approved protocol catalogue; conflicting or missing protocols fail to human review." },
      { path: "src/server/domain/protocols.test.ts", kind: "test", note: "Catalogue validation, source linkage and conflict handling." },
      { path: "src/client/CallEvidence.tsx", kind: "code", note: "Shows source evidence, open gaps and review state to the operator." },
      { path: "src/client/CallEvidence.test.tsx", kind: "test", note: "Evidence, gap and stale-review behaviour in the interface." },
      { path: "src/server/domain/evaluation.ts", kind: "code", note: "Publishes evidence limitations and a limited-evidence tier per language." },
      { path: "docs/implementation-evidence.md", kind: "doc", note: "Evidence limitations that operators and the Ministry must read." }
    ],
    liveChecks: ["evaluation-limitations"],
    status: "partially",
    gaps: [
      "No instructions for use for deployers: intended purpose, accuracy on representative data, known risk circumstances, performance per group and oversight measures.",
      "Accuracy figures are synthetic fixtures; no metrics are declared on real or representative audio.",
      "Confidence values are provider scores, not calibrated probabilities (AIQ-004).",
      "Model, prompt and index versions are not shown with each output (REC-003).",
      "Interface text is demonstration terminology, not a qualified clinical translation."
    ]
  },
  {
    article: "14", title: "Human oversight", addressee: "provider",
    requirement: "Systems must be designed so that natural persons can oversee them effectively: understand capacities and limits, stay aware of automation bias, interpret output, decide not to use or to override it, and intervene or stop the system (Article 14(4)).",
    control: "Dispatch is a human act. The server refuses an approval without a verified location, an eligible unit, an authorised role and an explicit action; silence is never approval. The operator can reject, override with a reason or switch to manual mode, and later evidence reopens the decision for review.",
    evidence: [
      { path: "src/server/domain/simulation.ts", kind: "code", note: "approveDispatch needs an authorised role, a verified location, an eligible available unit and, for an alternative, a reasoned override." },
      { path: "src/server/domain/decisions.test.ts", kind: "test", note: "Override reasons, eligibility, stale evidence and independent record review." },
      { path: "src/server/domain/evaluation.ts", kind: "code", note: "Replays every scenario and checks that the gate rejects an unauthorised role and an unsuitable unit." },
      { path: "src/server/domain/live-call.ts", kind: "code", note: "Escalates to a human on urgency, uncertainty, unsupported language or a request for a person; shadow mode suppresses all automation." },
      { path: "src/server/domain/live-call.test.ts", kind: "test", note: "Escalation, containment and shadow isolation." },
      { path: "src/server/auth.ts", kind: "code", note: "Opt-in bearer-token authentication that binds the claimed role to the authenticated identity." },
      { path: "src/server/auth.test.ts", kind: "test", note: "Token verification and role binding." },
      { path: "src/client/roles.ts", kind: "code", note: "Twelve simulated roles with role-specific authority." },
      { path: "scope.md", kind: "doc", note: "Autonomy levels and the explicit exclusion of autonomous dispatch." }
    ],
    liveChecks: ["human-approval-enforced"],
    status: "partially",
    gaps: [
      "Roles are supplied by the client unless AUTH_REQUIRE=true; there is no enterprise identity, multi-factor authentication or session revocation.",
      "No human-factors study of automation bias, anchoring or cognitive load (HUM-007), and no training or competence records (HUM-005).",
      "No supervisor switch to suspend assistance by centre, capability, model, protocol version or language (HUM-008); manual mode is per session.",
      "Override and acceptance rates are not monitored yet (roadmap item 18), so rubber-stamping would not be seen.",
      "Effective oversight cannot be shown until trained operators use the system in a training room or in shadow evaluation."
    ]
  },
  {
    article: "15", title: "Accuracy, robustness and cybersecurity", addressee: "provider",
    requirement: "An appropriate and consistent level of accuracy, declared with its metrics; resilience to errors, faults and inconsistencies, including technical redundancy and fail-safe plans; resilience against attempts by third parties to alter use, outputs or performance.",
    control: "A circuit breaker, timeout and bounded retry wrap every external dependency. A bounded queue sheds load instead of growing without limit. Security headers, rate limits and opt-in authentication protect the API, and failures fall back to manual operation.",
    evidence: [
      { path: "src/server/resilience.ts", kind: "code", note: "Circuit breaker, timeout and bounded retry around Azure Speech, Azure Maps and Local Foundry." },
      { path: "src/server/resilience.test.ts", kind: "test", note: "Breaker states, timeouts and retry limits." },
      { path: "src/server/chaos.test.ts", kind: "test", note: "A persistently failing dependency opens its circuit; the application stays responsive." },
      { path: "src/server/queue.ts", kind: "code", note: "Bounded admission queue that answers 503 under overload." },
      { path: "src/server/queue.test.ts", kind: "test", note: "Concurrency limit, wait-list limit and slot release on failure." },
      { path: "src/server/app.ts", kind: "code", note: "Security headers, per-client rate limiting, body-size limits and opt-in authentication." },
      { path: "src/server/app-hardening.test.ts", kind: "test", note: "Hardening, role binding and back-pressure through the HTTP API." },
      { path: "src/server/data/offline-outbox.ts", kind: "code", note: "Centre-local store-and-forward for session creation and deletion when the store is unreachable." },
      { path: "src/server/data/offline-outbox.test.ts", kind: "test", note: "Buffering, replay and the fail-fast path for arbitrary updates." },
      { path: "src/server/domain/evaluation.ts", kind: "code", note: "Accuracy, safety and escalation metrics by scenario and language, all on synthetic fixtures." },
      { path: "scripts/load-test.k6.js", kind: "script", note: "Load test; needs a separately installed k6 binary and has not been run here." },
      { path: "scripts/failover-drill.sh", kind: "script", note: "Scripted PostgreSQL failover drill; not executed here." },
      { path: "deploy/azure-local/aks/hpa.yaml", kind: "config", note: "Horizontal pod autoscaling for the AKS Arc deployment." }
    ],
    liveChecks: ["health-ok", "circuits-closed", "safety-pass-rate"],
    status: "partially",
    gaps: [
      "Accuracy is stated on synthetic fixtures only: no thresholds approved per scenario and language (AIQ-003), no measurement on representative audio.",
      "No independent penetration test or emergency-workflow red team (SEC-010); CSP and COEP are left to the operator.",
      "The load and failover scripts have not been run in this environment; no approved latency budget or six-centre concurrency test exists.",
      "No multi-region failover for the AI providers and no exercised model rollback (AIQ-010).",
      "No drift monitoring for audio conditions, languages or protocols (AIQ-007)."
    ]
  },
  {
    article: "26", title: "Obligations of deployers", addressee: "deployer",
    requirement: "The deployer uses the system per its instructions, assigns oversight to competent, trained and authorised people, controls input data, monitors operation and reports risks and serious incidents, keeps the logs for at least six months, informs workers and their representatives, registers as a public authority, uses the provider's information for its data-protection impact assessment and informs the persons affected (Article 26).",
    control: "None. The repository states these duties as requirements and keeps the system synthetic-only so that none is triggered yet.",
    evidence: [
      { path: "docs/regulatory-requirements.md", kind: "doc", note: "Requirements WRK-001 to WRK-006, HUM-005, PRIV-001 and MON-002, which Article 26 maps to. None is implemented." },
      { path: "docs/assurance-register.md", kind: "doc", note: "Acceptance blockers by release stage." }
    ],
    liveChecks: [],
    status: "not-started",
    gaps: [
      "Provider and deployer roles are not determined (DEC-01, GOV-003).",
      "No named, trained and authorised oversight personnel (Article 26(2); HUM-005).",
      "No log retention schedule; the logs must be kept for at least six months (Article 26(6)).",
      "Workers and their representatives have not been informed or consulted (Article 26(7); Co-operation Act 1333/2021; WRK-001).",
      "No data-protection impact assessment and no process for monitoring operation and reporting risks or serious incidents (Article 26(5), 26(9); PRIV-001, MON-002).",
      "Registration in the EU database as a public authority and information to the persons affected are not prepared (Article 26(8), 26(11))."
    ]
  },
  {
    article: "27", title: "Fundamental rights impact assessment", addressee: "deployer",
    requirement: "Before first use, a public body deploying an Annex III system assesses the impact on fundamental rights: its processes, period and frequency of use, the persons and groups likely to be affected, specific risks of harm, human oversight measures and what happens if the risks materialise, including governance and complaints; the result is notified to the market surveillance authority.",
    control: "None. GOV-005 makes the assessment a P0 requirement before any operational deployment.",
    evidence: [
      { path: "docs/regulatory-requirements.md", kind: "doc", note: "GOV-005 requires an approved assessment before public-sector deployment; section 2 lists it as not provided." },
      { path: "docs/assurance-register.md", kind: "doc", note: "Governance position: the proof of concept is an evidence-building system, not a conformity claim." }
    ],
    liveChecks: [],
    status: "not-started",
    gaps: [
      "No fundamental rights impact assessment exists.",
      "Callers, patients, bystanders, children, speakers of minority languages and people with disabilities are named in the requirements but not assessed.",
      "No complaint and redress mechanism and no description of oversight measures for the assessment.",
      "Notifying the result to the market surveillance authority is not prepared.",
      "The assessment must be repeated when the use of the system changes."
    ]
  }
];

export interface FurtherObligation {
  ref: string;
  title: string;
  status: "not-started";
  note: string;
  evidence: EvidenceRef[];
}

export const furtherObligations: readonly FurtherObligation[] = [
  {
    ref: "Article 17", title: "Quality management system", status: "not-started",
    note: "A provider-side system covering design, testing, data management, risk management, post-market monitoring and incident reporting. No QMS exists (GOV-007).",
    evidence: [{ path: "docs/regulatory-requirements.md", kind: "doc", note: "GOV-007 and deliverable 14." }]
  },
  {
    ref: "Article 43", title: "Conformity assessment", status: "not-started",
    note: "No conformity assessment has been planned with a notified body or by internal control, and no route has been chosen.",
    evidence: [{ path: "docs/assurance-register.md", kind: "doc", note: "Acceptance blockers: no conformity assessment was supplied." }]
  },
  {
    ref: "Articles 47–49", title: "Declaration of conformity, CE marking and registration", status: "not-started",
    note: "Depend on a completed conformity assessment; registration in the EU database applies to the provider and, for public authorities, to the deployer.",
    evidence: [{ path: "docs/regulatory-requirements.md", kind: "doc", note: "Compliance finish line and deliverables 2 and 30." }]
  },
  {
    ref: "Article 72", title: "Post-market monitoring", status: "not-started",
    note: "No monitoring plan and no service that compares shadow or live outcomes with a baseline (MON-001 to MON-007; roadmap item 19).",
    evidence: [{ path: "docs/resilience-scale-roadmap.md", kind: "doc", note: "Item 19 describes the missing service." }]
  },
  {
    ref: "Article 73", title: "Serious-incident reporting", status: "not-started",
    note: "An in-memory incident tracker with NIS2-style timers exists, but it is not an AI Act reporting process and loses its history on restart.",
    evidence: [{ path: "src/server/domain/operational-incidents.ts", kind: "code", note: "Tracker with 24-hour, 72-hour and one-month milestones; a tracking mechanism, not a legal determination." }]
  }
];

export type RiskTier = "high-risk" | "likely-high-risk" | "likely-outside" | "conditional";

export interface CapabilityClassification {
  id: string;
  name: string;
  agent: string;
  description: string;
  tier: RiskTier;
  reasoning: string;
  /** Other regimes that may apply to the capability. */
  alsoCheck: string[];
  evidence: EvidenceRef[];
}

export const counselNotice =
  "To be confirmed with counsel (DEC-01, DEC-02). The Commission's draft guidelines on classifying high-risk systems were published for consultation on 19 May 2026 and are reported to treat pure transcription of emergency calls as outside Annex III 5(d), while systems that classify calls to assign urgency or that route or prioritise dispatch are high-risk. The final text may differ.";

export const capabilities: readonly CapabilityClassification[] = [
  {
    id: "transcription-translation", name: "Transcription and translation", agent: "Call Assist Agent",
    description: "Speech-to-text and translation of the caller's words for the operator.",
    tier: "likely-outside",
    reasoning: "Turning speech into text, and text into another language, neither evaluates nor classifies the call and sets no dispatch priority. Reports of the draft guidelines place transcription that does not evaluate or classify the call outside 5(d). The position changes if transcripts feed urgency scoring, routing or automatic classification.",
    alsoCheck: ["GDPR (voice recordings, health and location data) and Act 692/2010", "Article 50 transparency duties, if output is shown to callers"],
    evidence: [{ path: "src/client/ContinuousSpeech.tsx", kind: "code", note: "Continuous recognition and translation connected to saved synthetic calls." }]
  },
  {
    id: "fact-extraction", name: "Fact extraction", agent: "Call Assist Agent",
    description: "Structured facts such as location, symptoms and hazards, each with confidence and source line.",
    tier: "likely-high-risk",
    reasoning: "Facts such as symptoms and hazards are the evaluation input for classification and priority. Once they select protocol questions or an urgency class the system evaluates the call. Counsel should decide whether extraction presented only as unconfirmed draft facts stays outside 5(d).",
    alsoCheck: ["Medical-device software qualification if facts drive clinical advice (DEC-05)"],
    evidence: [{ path: "src/server/domain/live-facts.ts", kind: "code", note: "Bounded multilingual extraction with assertion handling." }]
  },
  {
    id: "triage-guidance", name: "Triage-guidance suggestions", agent: "Triage Guidance Agent",
    description: "Recommends the next question from an approved, versioned protocol.",
    tier: "high-risk",
    reasoning: "Choosing and recommending protocol questions from the call content evaluates the call and shapes the urgency assessment, which is the evaluation and classification of emergency calls named in 5(d). A human asking the question does not change the classification.",
    alsoCheck: ["Medical-device software qualification under Regulation (EU) 2017/745 (DEC-05)", "Chapter 6a automated decision-making rules (DEC-12)"],
    evidence: [{ path: "src/server/domain/protocols.ts", kind: "code", note: "Approved protocol catalogue, citations and conflict handling." }]
  },
  {
    id: "dispatch-proposals", name: "Dispatch proposals", agent: "Dispatch Proposal Agent",
    description: "Ranks eligible response units for a human to approve.",
    tier: "high-risk",
    reasoning: "5(d) names systems used to dispatch, or to establish priority in dispatching, emergency first response services. A human pressing approve does not remove the system from the classification.",
    alsoCheck: ["Resource and routing data ownership (DEC-06)"],
    evidence: [{ path: "src/shared/resources.ts", kind: "code", note: "Capability and availability rules shared by the interface and the server." }]
  },
  {
    id: "non-urgent-automation", name: "Non-urgent contact automation", agent: "Non-Urgent Contact Agent",
    description: "Completes a clearly non-urgent contact inside an approved script and escalates anything else.",
    tier: "high-risk",
    reasoning: "Deciding that a contact is non-urgent classifies the call and takes it out of the emergency queue, and the agent acts on its own inside its script (L3). The Article 6(3) derogations are hard to invoke where a wrong classification can delay emergency help.",
    alsoCheck: ["Chapter 6a automated decision-making rules (DEC-12)", "Article 50(1): tell the caller that they are dealing with an automated system"],
    evidence: [{ path: "src/server/domain/live-call.ts", kind: "code", note: "Bounded script, disclosure that the service is automated, and escalation on urgency, uncertainty or a request for a person." }]
  },
  {
    id: "incident-drafting", name: "Incident-record drafting", agent: "Incident Record Agent",
    description: "Drafts the structured incident record after the call; a human reviews and accepts it.",
    tier: "likely-outside",
    reasoning: "A draft that records what was said and what the operator decided does not itself evaluate the call, set priority or dispatch. It becomes relevant if its classification field feeds triage or reporting that influences dispatch priority. The Article 6(3)(a) and (b) derogations may apply; counsel should decide and document it.",
    alsoCheck: ["Act 703/2023 client-data and Kanta obligations if records enter patient systems (DEC-03, DEC-04)"],
    evidence: [{ path: "src/client/IncidentEditor.tsx", kind: "code", note: "Editable, source-preserving draft with independent human review." }]
  },
  {
    id: "qa-copilot", name: "QA copilot", agent: "QA copilot",
    description: "Reviews every ended call against a rubric, cites evidence and suggests coaching.",
    tier: "conditional",
    reasoning: "It reads calls after they end and cannot affect dispatch, so it falls outside 5(d). Because it scores individual operators it falls under Annex III point 4(b), systems that monitor and evaluate the performance and behaviour of workers, when its output feeds decisions about individuals. Keep it to coaching and aggregate quality unless a consulted workforce data policy says otherwise.",
    alsoCheck: ["Co-operation Act 1333/2021 and the workforce data policy (WRK-006)", "GDPR: employee data"],
    evidence: [{ path: "src/shared/ministry/assurance/qa.ts", kind: "code", note: "Deterministic rule engine over transcripts, logs and records." }]
  }
];

export type AutonomyLevel = 0 | 1 | 2 | 3;

export const autonomyLevels: Readonly<Record<AutonomyLevel, string>> = {
  0: "L0, no AI: deterministic rules or a human do the task.",
  1: "L1, assistive: the AI suggests or displays and a human acts.",
  2: "L2, autonomous drafting: the AI prepares a draft that has no effect until a human reviews and accepts it.",
  3: "L3, bounded autonomy: the AI completes a task alone inside a pre-approved script and escalates to a human outside it."
};

export interface AgentAutonomy {
  agent: string;
  level: AutonomyLevel;
  /** The highest level scope.md allows for the agent. */
  ceiling: AutonomyLevel;
  /** Whether the agent works on an emergency call while it is in progress. */
  emergencyPath: boolean;
  mayDo: string;
  mustNotDo: string;
  humanStep: string;
  enforcement: EvidenceRef[];
}

export const humanInCommandRule =
  "AI assists and a human decides every emergency dispatch. No agent executes, approves or releases a dispatch, and approval is an explicit human action: silence or a timeout is never approval. Level L3 is confined to non-urgent contacts inside an approved script and stops at any sign of urgency, uncertainty, an unsupported language or a request for a person. An agent's level changes only by a governance-board decision (GOV-008, GOV-009), which is the guard against gliding autonomy.";

export const agents: readonly AgentAutonomy[] = [
  {
    agent: "Call Assist Agent", level: 1, ceiling: 1, emergencyPath: true,
    mayDo: "Transcribe, translate, extract facts and show confidence.",
    mustNotDo: "Take control of the call, confirm a fact or change policy; low-confidence facts stay unconfirmed.",
    humanStep: "The operator confirms facts and location.",
    enforcement: [
      { path: "src/server/domain/live-facts.ts", kind: "code", note: "Extraction with assertion handling." },
      { path: "src/server/domain/live-facts.test.ts", kind: "test", note: "Negation, uncertainty and multilingual extraction." }
    ]
  },
  {
    agent: "Triage Guidance Agent", level: 1, ceiling: 2, emergencyPath: true,
    mayDo: "Recommend the next question from an approved, versioned protocol.",
    mustNotDo: "Diagnose, classify on its own or execute a disposition.",
    humanStep: "The operator asks, interprets the answer and decides.",
    enforcement: [
      { path: "src/server/domain/protocols.ts", kind: "code", note: "Approved catalogue; conflict or expiry fails to human review." },
      { path: "src/server/domain/protocols.test.ts", kind: "test", note: "Catalogue, citation and conflict tests." }
    ]
  },
  {
    agent: "Location Verification Agent", level: 1, ceiling: 1, emergencyPath: true,
    mayDo: "List candidate locations with confidence and source.",
    mustNotDo: "Resolve a location on its own: an unverified location blocks resource approval.",
    humanStep: "The operator verifies exactly one location.",
    enforcement: [{ path: "src/server/domain/simulation.ts", kind: "code", note: "verifyLocation and the approval prerequisite." }]
  },
  {
    agent: "Dispatch Proposal Agent", level: 1, ceiling: 1, emergencyPath: true,
    mayDo: "Rank eligible units by suitability, distance and estimated arrival.",
    mustNotDo: "Approve or release a dispatch. An ineligible unit fails server approval and an alternative needs a reasoned override.",
    humanStep: "An operator, dispatcher or supervisor approves explicitly.",
    enforcement: [
      { path: "src/server/domain/simulation.ts", kind: "code", note: "approveDispatch and rankResponseUnits." },
      { path: "src/shared/resources.ts", kind: "code", note: "Eligibility rules shared with the interface." },
      { path: "src/server/domain/decisions.test.ts", kind: "test", note: "Eligibility, ranking and override-reason tests." }
    ]
  },
  {
    agent: "Incident Record Agent", level: 2, ceiling: 2, emergencyPath: false,
    mayDo: "Draft the incident record from the call, with sources.",
    mustNotDo: "Approve its own draft. Review needs an independent human, acknowledgement of every unconfirmed field and a current revision; dispatch never approves the record.",
    humanStep: "The reviewer accepts or edits the record.",
    enforcement: [
      { path: "src/server/domain/simulation.ts", kind: "code", note: "updateRecord and approveRecord." },
      { path: "src/client/IncidentEditor.tsx", kind: "code", note: "Editor with revision checks and uncertainty acknowledgement." },
      { path: "src/client/IncidentEditor.test.tsx", kind: "test", note: "Review and invalidation behaviour." }
    ]
  },
  {
    agent: "Non-Urgent Contact Agent", level: 3, ceiling: 3, emergencyPath: false,
    mayDo: "Complete an eligible non-urgent contact inside an approved script, after disclosing that it is automated.",
    mustNotDo: "Handle an urgent, ambiguous or unsupported contact: it escalates to a human and stops.",
    humanStep: "A human takes over at any time and on any sign of urgency.",
    enforcement: [
      { path: "src/server/domain/live-call.ts", kind: "code", note: "Script containment and escalation." },
      { path: "src/server/domain/live-call.test.ts", kind: "test", note: "Hidden-emergency, out-of-script and provider-failure regressions." }
    ]
  },
  {
    agent: "Safety Policy", level: 0, ceiling: 0, emergencyPath: true,
    mayDo: "Check authority, location, availability, escalation, confidence, language and fallback on the server.",
    mustNotDo: "Be overridden by caller speech: caller content is data, never an instruction.",
    humanStep: "Not applicable: deterministic rules, not an AI agent.",
    enforcement: [{ path: "src/server/domain/simulation.ts", kind: "code", note: "Server-side gates." }]
  },
  {
    agent: "QA copilot", level: 1, ceiling: 1, emergencyPath: false,
    mayDo: "Review ended calls against a rubric, cite evidence and suggest coaching.",
    mustNotDo: "Touch a call in progress, dispatch or alert, or feed individual performance decisions without a consulted workforce data policy.",
    humanStep: "A supervisor reads the evidence and decides what to do.",
    enforcement: [
      { path: "src/shared/ministry/assurance/qa.ts", kind: "code", note: "Reads transcripts, logs and records only." },
      { path: "src/shared/ministry/assurance/qa.test.ts", kind: "test", note: "The engine never reads ground truth or latent skill." }
    ]
  }
];

export interface OpenDecision {
  id: string;
  decision: string;
  approvers: string;
  /** Where the decision is recorded as required. */
  source: string;
}

/** Copied from docs/regulatory-requirements.md section 4; a test keeps the two in step. */
export const regulatoryDecisions: readonly OpenDecision[] = [
  { id: "DEC-01", decision: "Confirm AI Act Annex III classification and provider/deployer roles", approvers: "Legal, AI governance, executive sponsor", source: "docs/regulatory-requirements.md" },
  { id: "DEC-02", decision: "Determine whether the Article 6 narrow exception is relevant; document why it does or does not apply", approvers: "Legal, AI governance", source: "docs/regulatory-requirements.md" },
  { id: "DEC-03", decision: "Determine whether any component is a client information system under Act 703/2023", approvers: "Clinical IT, legal, Kanta specialist", source: "docs/regulatory-requirements.md" },
  { id: "DEC-04", decision: "Determine Kanta, Astori, interoperability, testing, and certification obligations", approvers: "Clinical IT, Kanta specialist", source: "docs/regulatory-requirements.md" },
  { id: "DEC-05", decision: "Determine MDR qualification and classification", approvers: "Clinical safety, Fimea/MDR specialist", source: "docs/regulatory-requirements.md" },
  { id: "DEC-06", decision: "Determine controller, joint-controller, processor, and recipient roles for every data flow", approvers: "DPO, legal", source: "docs/regulatory-requirements.md" },
  { id: "DEC-07", decision: "Determine the lawful basis for every processing purpose", approvers: "DPO, legal, statutory owner", source: "docs/regulatory-requirements.md" },
  { id: "DEC-08", decision: "Approve the statutory records and retention model", approvers: "Records management, legal, DPO", source: "docs/regulatory-requirements.md" },
  { id: "DEC-09", decision: "Determine NIS2 entity classification and competent authority", approvers: "CISO, legal, Traficom liaison", source: "docs/regulatory-requirements.md" },
  { id: "DEC-10", decision: "Approve cloud classification, PiTuKri scope, residency, and support-access model", approvers: "CISO, agency security authority", source: "docs/regulatory-requirements.md" },
  { id: "DEC-11", decision: "Determine Findata or controller permit route for every secondary-use dataset", approvers: "DPO, research/data governance", source: "docs/regulatory-requirements.md" },
  { id: "DEC-12", decision: "Determine whether Chapter 6a automated-decision rules apply to each automated workflow", approvers: "Legal, information management", source: "docs/regulatory-requirements.md" }
];

/** Copied from PPT/112.md section 10; a test keeps the two in step. */
export const architectureDecisions: readonly OpenDecision[] = [
  { id: "ARC-01", decision: "Which telephony audio and ERICA interfaces are approved and supported?", approvers: "Agency architecture", source: "PPT/112.md" },
  { id: "ARC-02", decision: "What are national peak simultaneous calls and target AI coverage?", approvers: "Agency operations", source: "PPT/112.md" },
  { id: "ARC-03", decision: "What are acceptable end-to-end latency and critical-error thresholds per use case?", approvers: "Agency operations, clinical and protocol owners", source: "PPT/112.md" },
  { id: "ARC-04", decision: "Must each centre retain AI assistance during complete WAN isolation?", approvers: "Agency architecture, Ministry", source: "PPT/112.md" },
  { id: "ARC-05", decision: "What are the required data placement, retention, and offline-operation constraints?", approvers: "DPO, records management, CISO", source: "PPT/112.md" },
  { id: "ARC-06", decision: "Which exact Azure Local, GPU, Kubernetes, and model-runtime combination is supported in the intended connectivity mode?", approvers: "Agency architecture, supplier", source: "PPT/112.md" },
  { id: "ARC-07", decision: "How are operator approvals, corrections, and accountability recorded?", approvers: "Agency operations, legal", source: "PPT/112.md" }
];

export interface Milestone {
  id: string;
  /** ISO date. */
  due: string;
  label: string;
  /** Agreed or published dates versus dates this plan proposes. */
  basis: "legal-deadline" | "proposed";
  articles: string;
  source?: SourceRef;
}

export const milestones: readonly Milestone[] = [
  { id: "classification", due: "2026-12-31", basis: "proposed", articles: "6, 26", label: "Counsel confirms provider and deployer roles and the Annex III classification per capability (DEC-01, DEC-02)." },
  { id: "fria-dpia", due: "2027-03-31", basis: "proposed", articles: "14, 26, 27", label: "Fundamental rights and data-protection impact assessments scoped; the training-room protocol agreed with employee representatives." },
  { id: "rtt", due: "2027-06-28", basis: "legal-deadline", articles: "n/a", label: "Real-time text deadline: a parallel workload for the same operators and systems.", source: sources.rtt },
  { id: "risk-data-docs", due: "2027-06-30", basis: "proposed", articles: "9, 10, 11, 14", label: "Risk-management file, data-governance records and technical-documentation skeleton complete; training-room study reports the first human-oversight evidence." },
  { id: "shadow-evidence", due: "2027-09-30", basis: "proposed", articles: "10, 13, 15, 17, 72", label: "Within the Mittari 5 pilot year: shadow evaluation reports per-language accuracy and silent-error rate; quality-management system, post-market monitoring plan and instructions for use drafted.", source: sources.performanceAgreement },
  { id: "readiness", due: "2027-11-01", basis: "proposed", articles: "27, 43", label: "Conformity-assessment readiness review; fundamental rights impact assessment approved and notified." },
  { id: "applies", due: "2027-12-02", basis: "legal-deadline", articles: "all", label: "High-risk obligations for Annex III systems apply.", source: sources.digitalOmnibus }
];

export const classificationSources: readonly SourceRef[] = [
  { label: "Regulation (EU) 2024/1689, the AI Act", url: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng" },
  sources.digitalOmnibus,
  { label: "European Commission: draft guidelines on the classification of high-risk AI systems (consultation opened 19 May 2026)", url: "https://digital-strategy.ec.europa.eu/en/library/draft-commission-guidelines-classification-high-risk-ai-systems", date: "2026-05-19" },
  { label: "McCann FitzGerald: Essential Services Spotlight, draft guidelines on high-risk classification (commentary)", url: "https://www.mccannfitzgerald.com/knowledge/technology-and-innovation/essential-services-spotlight-eu-ai-act-draft-guidelines-on-high-risk-ai-classification" },
  { label: "Confir: AI emergency dispatch under Annex III point 5(d)", url: "https://confir.eu/annex-iii/emergency-services-dispatch" },
  sources.performanceAgreement,
  sources.ministryAiColumn,
  sources.eenaAiReport
];
