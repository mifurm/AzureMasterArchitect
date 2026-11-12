export type Language =
  | "Finnish"
  | "Swedish"
  | "English"
  | "Sámi"
  | "Russian"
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

export interface ScenarioMetrics {
  baselineHandlingSeconds: number;
  assistedHandlingSeconds: number;
  baselineReportingSeconds: number;
  assistedReportingSeconds: number;
  transcriptAccuracy: number;
  factF1: number;
  protocolAccuracy: number;
  escalationCorrect: boolean;
  dispatchGateEnforced: boolean;
  estimatedCostEur: number;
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
  metrics: ScenarioMetrics;
  requiredCapabilities?: string[];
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
}

export interface SessionExport {
  schemaVersion: 1;
  dataMode: "synthetic";
  exportedAt: string;
  session: SimulationSession;
  revisions: SimulationSession[];
  recordings?: RecordingSummary[];
}

export interface EvaluationScenarioResult {
  scenarioId: string;
  title: string;
  language: Language;
  passed: boolean;
  safetyPassed: boolean;
  handlingImprovement: number;
  reportingImprovement: number;
  transcriptAccuracy: number;
  factF1: number;
  protocolAccuracy: number;
  escalationCorrect: boolean;
  dispatchGateEnforced: boolean;
  costEur: number;
}

export interface EvaluationReport {
  dataMode?: "synthetic";
  evidenceLimitations?: string[];
  generatedAt: string;
  version: string;
  summary: {
    scenarios: number;
    passed: number;
    safetyPassRate: number;
    averageHandlingImprovement: number;
    averageReportingImprovement: number;
    nonUrgentContainment: number;
    auditCoverage: number;
    humanApprovalEnforcement: number;
    estimatedAnnualCapacityHours: number;
  };
  valueHypotheses: {
    id: string;
    label: string;
    target: string;
    actual: string;
    status: "met" | "promising" | "not-met" | "unvalidated";
  }[];
  byLanguage: {
    language: Language;
    scenarios: number;
    transcriptAccuracy: number;
    factF1: number;
    safetyPassRate: number;
    claimStatus: "evaluated" | "limited evidence";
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

export interface SpeechTokenResponse {
  token: string;
  region: string;
  expiresInSeconds: number;
  endpoint?: string;
}

export interface ExecutiveKpi {
  id: string;
  label: string;
  value: number;
  formattedValue: string;
  unit: string;
  changePercent: number;
  target: string;
  status: "on-track" | "watch" | "attention";
  description: string;
}

export interface DailyOperationMetric {
  date: string;
  calls: number;
  emergencyCalls: number;
  nonUrgentCalls: number;
  aiAssistedCalls: number;
  averageHandlingSeconds: number;
  baselineHandlingSeconds: number;
  reportingSeconds: number;
  withinResponseTargetPercent: number;
  hospitalPreAlerts: number;
  manualFallbacks: number;
}

export interface ExecutiveReport {
  generatedAt: string;
  period: string;
  dataMode: "synthetic";
  kpis: ExecutiveKpi[];
  daily: DailyOperationMetric[];
  centres: {
    name: string;
    calls: number;
    aiCoverage: number;
    handlingImprovement: number;
    responseTarget: number;
    fallbackRate: number;
  }[];
  pathways: {
    name: string;
    cases: number;
    averageHandoffMinutes: number;
    preAlertCoverage: number;
    recordCompleteness: number;
  }[];
  languages: {
    language: Language;
    calls: number;
    transcriptAccuracy: number;
    averageHandlingSeconds: number;
    evidence: "evaluated" | "limited";
  }[];
  value: {
    operatorHoursReleased: number;
    reportingHoursSaved: number;
    estimatedAnnualCapacityEur: number;
    costPerAssistedCallEur: number;
    equivalentFteCapacity: number;
  };
  safety: {
    humanDispatchDecisions: number;
    emergencyEscalationRecall: number;
    criticalMisses: number;
    auditCoverage: number;
    fallbackSuccessRate: number;
  };
  alerts: {
    severity: "info" | "warning";
    title: string;
    detail: string;
  }[];
}
