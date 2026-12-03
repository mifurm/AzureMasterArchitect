import type {
  DatabaseServerState,
  DatabaseStartResult,
  DatabaseStatus,
  FactReview,
  EvaluationReport,
  ExecutiveReport,
  HumanRole,
  IncidentRecordField,
  LiveTranscriptInput,
  RecordReview,
  RecordingSummary,
  Scenario,
  SpeechTokenResponse,
  SessionSummary,
  ShadowReviewInput,
  SimulationSession
} from "../shared/types";
import type { FleetConfiguration, FleetRoute } from "../shared/fleet";
import type { AnalyticsResponse } from "../shared/analytics";

export type ScenarioSummary = Omit<Scenario, "steps"> & { stepCount: number };

/** What `GET /api/health` reports; it answers 503 with the same body while the database is stopped. */
export interface HealthSnapshot {
  status: "ok" | "degraded";
  version: string;
  database: { status: "ok" | "unavailable" };
  dependencies: { name: string; state: "closed" | "open" | "half-open"; consecutiveFailures: number }[];
  liveTurnQueue: { inFlight: number; waiting: number };
}

export interface AuditIntegrity {
  verified: boolean;
  eventCount: number;
  expectedHead: string;
  storedHead: string;
}

const databaseStates: readonly string[] = ["Ready", "Stopped", "Starting", "Stopping", "Updating", "Disabled", "Dropping", "Unknown"];

/** Anything that is not the status route's answer, such as an error page or another route's JSON, is not a status. */
const isDatabaseStatus = (value: unknown): value is DatabaseStatus => {
  if (typeof value !== "object" || value === null) return false;
  const { database, control } = value as Partial<DatabaseStatus>;
  return (database?.status === "ok" || database?.status === "unavailable") &&
    typeof control?.configured === "boolean" &&
    (control.state === undefined || databaseStates.includes(control.state)) &&
    (control.problem === undefined || control.problem === "not-permitted" || control.problem === "unreachable");
};

/** Why a request to start the database did not go through, as far as the person needs to know. */
export class DatabaseStartError extends Error {
  constructor(readonly kind: "busy" | "not-permitted" | "unreachable" | "failed") {
    super(`The database could not be started (${kind}).`);
    this.name = "DatabaseStartError";
  }
}

const request = async <T>(
  url: string,
  options?: RequestInit
): Promise<T> => {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers
    }
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({
      error: `Request failed with status ${response.status}`
    }))) as { error?: string };
    throw new Error(body.error ?? "Request failed.");
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
};

export const api = {
  analytics: () => request<AnalyticsResponse>("/api/analytics"),
  /** The deep check, with its body kept when the database is down (503), so the status bar can say why. */
  health: async (signal?: AbortSignal): Promise<HealthSnapshot> => {
    const response = await fetch("/api/health", { signal, headers: { Accept: "application/json" } });
    if (!response.ok && response.status !== 503) throw new Error(`The health check failed with status ${response.status}.`);
    return (await response.json()) as HealthSnapshot;
  },
  verifyAudit: (sessionId: string) =>
    request<AuditIntegrity>(`/api/sessions/${encodeURIComponent(sessionId)}/audit/verify`),
  /** Whether saved calls work and whether this environment can start the database; rejects when the answer is not a status. */
  database: async (signal?: AbortSignal): Promise<DatabaseStatus> => {
    const response = await fetch("/api/database", { signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`The database status check failed with status ${response.status}.`);
    const body: unknown = await response.json();
    if (!isDatabaseStatus(body)) throw new Error("The database status check did not answer a status.");
    return body;
  },
  /** Asks the server to start the stopped database. Resolves once Azure has accepted it; the server then takes minutes. */
  startDatabase: async (): Promise<DatabaseStartResult> => {
    const response = await fetch("/api/database/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: "{}"
    });
    if (response.ok) {
      const body = (await response.json().catch(() => ({}))) as Partial<DatabaseStartResult>;
      return { state: (body.state as DatabaseServerState | undefined) ?? "Starting" };
    }
    throw new DatabaseStartError(
      response.status === 403 ? "not-permitted" : response.status === 409 ? "busy" : response.status === 502 ? "unreachable" : "failed"
    );
  },
  fleetConfiguration: () => request<FleetConfiguration>("/api/fleet/config"),
  mapsToken: () => request<{ token: string }>("/api/maps/token"),
  fleetRoute: (sessionId: string, unitId: string, signal?: AbortSignal) =>
    request<FleetRoute>(`/api/sessions/${encodeURIComponent(sessionId)}/fleet/${encodeURIComponent(unitId)}/route`, { signal }),
  scenarios: () => request<ScenarioSummary[]>("/api/scenarios"),
  scenario: (id: string) => request<Scenario>(`/api/scenarios/${encodeURIComponent(id)}`),
  speechToken: () => request<SpeechTokenResponse>("/api/speech/token"),
  sessions: (limit = 50, offset = 0) =>
    request<SessionSummary[]>(`/api/sessions?limit=${limit}&offset=${offset}`),
  session: (id: string) =>
    request<SimulationSession>(`/api/sessions/${encodeURIComponent(id)}`),
  createSession: (
    scenarioId: string,
    mode: "scenario" | "live" = "scenario",
    assistanceMode: "demonstration" | "shadow" = "demonstration"
  ) =>
    request<SimulationSession>("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ scenarioId, mode, ...(mode === "live" ? { syntheticOnly: true, assistanceMode } : {}) })
    }),
  advance: (sessionId: string) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/advance`, {
      method: "POST"
    }),
  setManual: (sessionId: string, enabled: boolean) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/manual`, {
      method: "POST",
      body: JSON.stringify({ enabled })
    }),
  addManualTranscript: (sessionId: string, text: string) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/transcript/manual`, {
      method: "POST",
      body: JSON.stringify({ text })
    }),
  addOperatorNote: (sessionId: string, text: string) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/transcript/note`, {
      method: "POST",
      body: JSON.stringify({ text })
    }),
  recordFallback: (
    sessionId: string,
    action: "request-repeat" | "interpreter" | "text-channel"
  ) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/fallback`, {
      method: "POST",
      body: JSON.stringify({ action })
    }),
  approveDispatch: (sessionId: string, unitId: string, role: HumanRole, overrideReason?: string, expectedAuditId?: string) =>
    request<SimulationSession>(
      `/api/sessions/${sessionId}/dispatch/approve`,
      {
        method: "POST",
        body: JSON.stringify({ unitId, role, overrideReason, expectedAuditId })
      }
    ),
  rejectDispatch: (sessionId: string, reason: string, role: HumanRole, expectedAuditId?: string) =>
    request<SimulationSession>(
      `/api/sessions/${sessionId}/dispatch/reject`,
      {
        method: "POST",
        body: JSON.stringify({ reason, role, expectedAuditId })
      }
    ),
  reviewDispatchUpdates: (sessionId: string, role: HumanRole, note: string, expectedSourceLineId: string) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/dispatch/review-updates`, {
      method: "POST", body: JSON.stringify({ role, note, expectedSourceLineId })
    }),
  approveRecord: (sessionId: string, review: RecordReview) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/record/approve`, {
      method: "POST",
      body: JSON.stringify(review)
    }),
  updateRecord: (sessionId: string, changes: Partial<Record<IncidentRecordField, string>>, role: HumanRole, expectedRevision: number) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/record`, {
      method: "PATCH", body: JSON.stringify({ changes, role, expectedRevision })
    }),
  confirmFact: (sessionId: string, key: string, value: string, role: HumanRole, review?: FactReview) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/facts/${encodeURIComponent(key)}/confirm`, {
      method: "POST", body: JSON.stringify({ value, role, ...review })
    }),
  verifyLocation: (sessionId: string, candidateId: string, role: HumanRole) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/location/verify`, {
      method: "POST", body: JSON.stringify({ candidateId, role })
    }),
  appendLiveTurn: (sessionId: string, input: LiveTranscriptInput) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/transcript/live`, {
      method: "POST", body: JSON.stringify(input), signal: AbortSignal.timeout(10_000)
    }),
  closeLiveCall: (sessionId: string) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/live/close`, { method: "POST" }),
  reassessLiveCall: (sessionId: string, role: HumanRole, note: string) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/live/reassess`, {
      method: "POST", body: JSON.stringify({ role, note })
    }),
  addShadowReview: (sessionId: string, role: HumanRole, review: ShadowReviewInput) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/shadow/reviews`, {
      method: "POST", body: JSON.stringify({ ...review, role })
    }),
  reportLiveFailure: (sessionId: string, reason: string) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/live/failure`, {
      method: "POST", body: JSON.stringify({ reason }), signal: AbortSignal.timeout(10_000)
    }),
  recordLatency: (sessionId: string, id: string, durationMs: number) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/latency`, {
      method: "POST", body: JSON.stringify({ id, durationMs })
    }),
  recordings: (sessionId: string) =>
    request<RecordingSummary[]>(`/api/sessions/${sessionId}/recordings`),
  createRecording: (sessionId: string, contentType: string) =>
    request<RecordingSummary>(`/api/sessions/${sessionId}/recordings`, {
      method: "POST", body: JSON.stringify({ contentType, syntheticOnly: true })
    }),
  appendRecording: (sessionId: string, recordingId: string, sequence: number, data: Blob) =>
    request<RecordingSummary>(`/api/sessions/${sessionId}/recordings/${recordingId}/chunks/${sequence}`, {
      method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: data,
      signal: AbortSignal.timeout(15_000)
    }),
  completeRecording: (sessionId: string, recordingId: string) =>
    request<RecordingSummary>(`/api/sessions/${sessionId}/recordings/${recordingId}/complete`, { method: "POST" }),
  evaluation: () => request<EvaluationReport>("/api/evaluation"),
  executiveReport: () =>
    request<ExecutiveReport>("/api/reporting/executive")
};
