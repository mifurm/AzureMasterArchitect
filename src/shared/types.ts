import type { Provenance } from "./ministry/core/provenance.js";

export type Language =
  | "Finnish"
  | "Swedish"
  | "English"
  | "Polish"
  | "Sámi"
  | "Russian"
  | "Ukrainian"
  | "Arabic"
  | "Unsupported";

export type Actor =
  | "Caller"
  | "Operator"
  | "Dispatcher"
  | "Supervisor"
  | "Quality Evaluator"
  | "Hospital Receiving"
  | "Executive"
  | "Protocol Owner"
  | "Governance Reviewer"
  | "Platform Administrator"
  | "Language Specialist"
  | "Employee Representative"
  | "Call Assist Agent"
  | "Triage Guidance Agent"
  | "Location Verification Agent"
  | "Dispatch Proposal Agent"
  | "Incident Record Agent"
  | "Non-Urgent Contact Agent"
  | "Safety Policy"
  | "System";

export type HumanRole =
  | "caller"
  | "operator"
  | "dispatcher"
  | "supervisor"
  | "quality"
  | "hospital-clinician"
  | "executive"
  | "protocol-owner"
  | "governance"
  | "administrator"
  | "language-specialist"
  | "employee-representative";

export type SessionStatus =
  | "ready"
  | "active"
  | "awaiting-approval"
  | "completed"
  | "escalated"
  | "manual";

export interface TranscriptLine {
  id: string;
  atSeconds: number;
  speaker: "Caller" | "Operator" | "Automated service";
  original: string;
  translated?: string;
  translationLanguage?: Language;
  confidence: number;
  language: Language;
  source?: "scenario" | "speech" | "manual" | "script";
  durationSeconds?: number;
  recordingId?: string;
  translationStatus?: "translated" | "not-required" | "unavailable";
}

export interface Fact {
  key: string;
  label: string;
  value: string;
  confidence: number;
  status: "confirmed" | "unconfirmed" | "conflict";
  sourceLineId: string;
  assertion?: "present" | "absent" | "uncertain";
  evidenceText?: string;
  history?: {
    value: string;
    confidence: number;
    status: Fact["status"];
    sourceLineId: string;
    assertion?: Fact["assertion"];
  }[];
}

export interface FactReview {
  assertion?: "present" | "absent";
  expectedSourceLineId?: string;
}

export interface Guidance {
  id: string;
  question: string;
  rationale: string;
  citation: string;
  protocolVersion: string;
  mandatory: boolean;
  sourceLineIds?: string[];
  approval?: { owner: string; approvedAt: string };
}

export interface LocationCandidate {
  id: string;
  label: string;
  coordinates: [number, number];
  confidence: number;
  verified: boolean;
  source: string;
}

export interface ResponseUnit {
  id: string;
  label: string;
  type: "Ambulance" | "Police" | "Fire";
  etaMinutes: number;
  distanceKm: number;
  capabilities: string[];
  available: boolean;
  recommended: boolean;
  reason: string;
  eligible?: boolean;
  exclusionReason?: string;
  rank?: number;
}

export interface IncidentRecord {
  id: string;
  classification: string;
  summary: string;
  location: string;
  caller: string;
  people: string;
  hazards: string;
  response: string;
  completeness: number;
  status: "draft" | "approved";
  unconfirmedFields: string[];
  revision?: number;
  reviewedBy?: HumanRole;
  reviewedAt?: string;
  reviewNote?: string;
  fieldSources?: Partial<Record<IncidentRecordField, string[]>>;
  operatorEditedFields?: IncidentRecordField[];
}

export type IncidentRecordField =
  | "classification"
  | "summary"
  | "location"
  | "caller"
  | "people"
  | "hazards"
  | "response";

export interface RecordReview {
  role: HumanRole;
  acknowledgedFields: string[];
  note: string;
  expectedRevision?: number;
}

export interface LiveTranscriptInput {
  id: string;
  original: string;
  translated?: string;
  translationLanguage?: Language;
  language: Language;
  speaker: "Caller" | "Operator";
  confidence: number;
  atSeconds: number;
  durationSeconds?: number;
  recordingId?: string;
  translationStatus: "translated" | "not-required" | "unavailable";
}

export interface RecordingSummary {
  id: string;
  sessionId: string;
  contentType: string;
  createdAt: string;
  completedAt?: string;
  status: "active" | "completed";
  byteLength: number;
  chunks: number;
}

export interface CallGap {
  id: string;
  kind: "fact" | "location" | "protocol" | "resource" | "language" | "provider";
  assessment: string;
  status: "open" | "resolved" | "escalated";
  action?: string;
  check?: string;
  adjustment?: string;
  sourceLineIds: string[];
}

export interface LatencySample {
  id: string;
  stage: "transcript-processing" | "transcript-roundtrip";
  durationMs: number;
  timestamp: string;
  budgetMs?: number;
  exceeded: boolean;
}

export interface ShadowReviewInput {
  id: string;
  referenceId: string;
  referenceLanguage: Language;
  sourceLineId?: string;
  area: "transcript" | "translation" | "facts" | "draft";
  finding: string;
  outcome: "match" | "omitted" | "meaning-changed" | "uncertain";
  note: string;
  supersedesId?: string;
}

export interface ShadowReview extends ShadowReviewInput {
  reviewedBy: HumanRole;
  reviewedAt: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: Actor;
  action: string;
  detail: string;
  level: "info" | "success" | "warning" | "blocked";
  evidence?: string;
}

export interface ScenarioStep {
  id: string;
  label: string;
  transcript: TranscriptLine[];
  facts?: Fact[];
  guidance?: Guidance[];
  locations?: LocationCandidate[];
  resources?: ResponseUnit[];
  record?: IncidentRecord;
  warning?: string;
  status?: SessionStatus;
  events: Omit<AuditEvent, "id" | "timestamp">[];
}

export interface Scenario {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  kind: "emergency" | "non-urgent";
  language: Language;
  tags: string[];
  expectedOutcome: string;
  risk: "standard" | "elevated" | "critical";
  steps: ScenarioStep[];
  requiredCapabilities?: string[];
  /** Units the proposal agent releases once a human has verified the location, for a call whose address blocked the proposal. */
  unitsAfterLocation?: ResponseUnit[];
}

export interface SimulationSession {
  id: string;
  scenarioId: string;
  createdAt: string;
  updatedAt: string;
  status: SessionStatus;
  stepIndex: number;
  transcript: TranscriptLine[];
  facts: Fact[];
  guidance: Guidance[];
  locations: LocationCandidate[];
  resources: ResponseUnit[];
  record?: IncidentRecord;
  audit: AuditEvent[];
  manualMode: boolean;
  dispatchApproved: boolean;
  dispatchRejected: boolean;
  warning?: string;
  requiredCapabilities?: string[];
  workflowMode?: "scenario" | "live";
  assistanceMode?: "demonstration" | "shadow";
  callClosed?: boolean;
  gaps?: CallGap[];
  latency?: LatencySample[];
  shadowReviews?: ShadowReview[];
  nonUrgent?: {
    scriptId: string;
    version: string;
    state: "active" | "completed" | "escalated";
  };
  protocolEvidence?: {
    status: "not-configured" | "no-match" | "conflict" | "matched";
    protocolIds: string[];
    explanation: string;
  };
}

export interface SessionSummary {
  id: string;
  scenarioId: string;
  createdAt: string;
  updatedAt: string;
  status: SessionStatus;
  transcriptLines: number;
  /** Whether the incident record has been approved, which is what closes an incident. Absent while no record exists. */
  recordStatus?: "draft" | "approved";
  /** What the record says about the incident and where it is, when it says anything but "not confirmed". */
  classification?: string;
  location?: string;
  /** What the operator decided about the proposed response, once they have. */
  dispatch?: "approved" | "rejected";
}

export interface SessionExport {
  schemaVersion: 1;
  dataMode: "synthetic";
  exportedAt: string;
  session: SimulationSession;
  revisions: SimulationSession[];
  recordings?: RecordingSummary[];
}

/** Where a number came from. Shared with the Ministry showcase so every page uses the same vocabulary. */
export type EvidenceProvenance = Provenance;

export interface EvidenceSource {
  label: string;
  url?: string;
}

/** One claim with its provenance. The ledger never mixes measured results with modelled or published figures. */
export interface EvidenceLedgerEntry {
  id: string;
  group: "replayed" | "benchmark" | "modelled" | "published" | "pilot";
  label: string;
  value: string;
  provenance: EvidenceProvenance;
  basis: string;
  sources?: EvidenceSource[];
}

/** Outcome of replaying a scenario through the real policy code. Nothing here is a fixture. */
export interface EvaluationScenarioResult {
  scenarioId: string;
  title: string;
  language: Language;
  kind: "emergency" | "non-urgent";
  passed: boolean;
  safetyPassed: boolean;
  escalationCorrect: boolean;
  dispatchGateEnforced: boolean;
  auditValid: boolean;
  gateChecks: number;
}

export interface EvaluationReport {
  dataMode: "synthetic";
  evidenceLimitations: string[];
  generatedAt: string;
  version: string;
  summary: {
    scenarios: number;
    passed: number;
    safetyPassRate: number;
    humanApprovalEnforcement: number;
    auditCoverage: number;
    escalationHandling: number;
    /** How many replayed scenarios contain a critical indicator: the denominator behind `escalationHandling`. */
    escalationScenarios: number;
    gateChecks: number;
    silentErrorRatePercent: number;
    flaggedWrongEntitiesPercent: number;
    pilotMeasurements: number;
  };
  ledger: EvidenceLedgerEntry[];
  valueHypotheses: {
    id: string;
    label: string;
    target: string;
    actual: string;
    modelled?: string;
    provenance: EvidenceProvenance;
    status: "met" | "not-met" | "unvalidated";
  }[];
  byLanguage: {
    language: Language;
    replayedScenarios: number;
    replaySafetyPassRate?: number;
    speechSupport: "supported" | "unsupported" | "not-applicable";
    entityAccuracy?: number;
    silentErrorRate?: number;
    assumedWer?: number;
    claimStatus: "evaluated" | "limited evidence" | "not supported";
    note: string;
  }[];
  scenarios: EvaluationScenarioResult[];
  controls: {
    id: string;
    name: string;
    evidence: string;
    status: "pass" | "review";
  }[];
}

export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  mode: "simulation";
  timestamp: string;
}

/** What the PostgreSQL flexible server reports as its state; "Unknown" stands for a value this application does not know. */
export type DatabaseServerState = "Ready" | "Stopped" | "Starting" | "Stopping" | "Updating" | "Disabled" | "Dropping" | "Unknown";

/** Why the application cannot say, or change, what the server is doing: Azure refused it, or Azure did not answer. */
export type DatabaseControlProblem = "not-permitted" | "unreachable";

/** `GET /api/database`: whether saved calls work, and what the application can do about it. */
export interface DatabaseStatus {
  database: { status: "ok" | "unavailable" };
  control: {
    /** False when this environment has no server to start (local development, or the setting is absent). */
    configured: boolean;
    /** The server's state, read from Azure while the database is unreachable; "Ready" when it is reachable. */
    state?: DatabaseServerState;
    problem?: DatabaseControlProblem;
  };
}

/** `POST /api/database/start`: 202 while the server starts, 200 when it already runs. Failures add `problem` or `state`. */
export interface DatabaseStartResult {
  state: DatabaseServerState;
}

export interface SpeechTokenResponse {
  token: string;
  region: string;
  expiresInSeconds: number;
  endpoint?: string;
}

export interface ExecutiveFigure {
  id: string;
  label: string;
  value: string;
  provenance: EvidenceProvenance;
  /** Published or policy target the figure is compared with. */
  target?: string;
  status?: "on-track" | "watch" | "attention";
  detail: string;
  sources?: EvidenceSource[];
}

export interface ExecutiveRange {
  p10: number;
  p50: number;
  p90: number;
}

export interface ExecutiveReport {
  generatedAt: string;
  period: string;
  dataMode: "synthetic";
  /** What the Finnish authorities have published about 112 today. */
  published: ExecutiveFigure[];
  /** What a transparent model returns from editable assumptions (P10–P50–P90 over the assumption ranges). */
  modelled: ExecutiveFigure[];
  value: {
    secondsReturnedPerForwardedTask: ExecutiveRange;
    operatorHoursPerDay: ExecutiveRange;
    operatorHoursPerYear: ExecutiveRange;
    fte: ExecutiveRange;
    /** Gross value at the assumed loaded hourly rate, before AI running cost (which the pilot must measure). */
    grossEurPerYear: ExecutiveRange;
    /** Share of the published 2029 productivity adjustment need that the gross value would cover. */
    productivityNeedShare: ExecutiveRange;
    /** Share of the 5,330 to 6,100 notifications-per-duty-FTE gap that the freed capacity would close. */
    throughputGapClosedShare: ExecutiveRange;
    loadedRateEurPerHour: number;
    interpretedAlarmDelaySeconds: { today: number; assisted: number };
    /** A different route to the same quantity (queue simulation with the case-study parameters), shown beside the call model. */
    crossCheck: {
      fte: number;
      hoursPerYear: number;
      grossEurPerYear: number;
      productivityNeedShare: number;
      notificationsPerDutyFte: number;
    };
  };
  /** Safety properties measured by replaying scenarios through the real policy code. */
  safety: {
    scenarios: number;
    gateChecks: number;
    humanApprovalEnforcement: number;
    escalationHandling: number;
    /** Replayed scenarios that contain a critical indicator: the denominator behind `escalationHandling`. */
    escalationScenarios: number;
    auditCoverage: number;
  };
  /** Things the model cannot know and the pilot has to measure. */
  pilotWillMeasure: { id: string; label: string; measure: string }[];
  alerts: {
    severity: "info" | "warning";
    title: string;
    detail: string;
  }[];
}
