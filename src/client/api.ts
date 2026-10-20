import type {
  EvaluationReport,
  ExecutiveReport,
  HumanRole,
  Scenario,
  SpeechTokenResponse,
  SessionSummary,
  SimulationSession
} from "../shared/types";

export type ScenarioSummary = Omit<Scenario, "steps"> & { stepCount: number };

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
  scenarios: () => request<ScenarioSummary[]>("/api/scenarios"),
  speechToken: () => request<SpeechTokenResponse>("/api/speech/token"),
  sessions: (limit = 50, offset = 0) =>
    request<SessionSummary[]>(`/api/sessions?limit=${limit}&offset=${offset}`),
  session: (id: string) =>
    request<SimulationSession>(`/api/sessions/${encodeURIComponent(id)}`),
  createSession: (scenarioId: string) =>
    request<SimulationSession>("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ scenarioId })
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
  recordFallback: (
    sessionId: string,
    action: "request-repeat" | "interpreter" | "text-channel"
  ) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/fallback`, {
      method: "POST",
      body: JSON.stringify({ action })
    }),
  approveDispatch: (sessionId: string, unitId: string, role: HumanRole) =>
    request<SimulationSession>(
      `/api/sessions/${sessionId}/dispatch/approve`,
      {
        method: "POST",
        body: JSON.stringify({ unitId, role })
      }
    ),
  rejectDispatch: (sessionId: string, reason: string) =>
    request<SimulationSession>(
      `/api/sessions/${sessionId}/dispatch/reject`,
      {
        method: "POST",
        body: JSON.stringify({ reason })
      }
    ),
  approveRecord: (sessionId: string) =>
    request<SimulationSession>(`/api/sessions/${sessionId}/record/approve`, {
      method: "POST"
    }),
  evaluation: () => request<EvaluationReport>("/api/evaluation"),
  executiveReport: () =>
    request<ExecutiveReport>("/api/reporting/executive")
};
