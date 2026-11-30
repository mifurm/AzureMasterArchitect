import { getScenario, scenarios } from "../../../server/data/scenarios";
import {
  addManualTranscript, addOperatorNote, advanceSession, approveDispatch, approveRecord, confirmFact, createSession, recordFallbackAction,
  rejectDispatch, setManualMode, updateRecord, verifyLocation
} from "../../../server/domain/simulation";
import type { SimulationSession } from "../../../shared/types";
import { summariseSimulation } from "../../../shared/session-summary";
import type { ShiftApi } from "../shift/store";

/**
 * The server's real state machine behind an in-memory store, with the methods the workstation calls. A test of the
 * workstation therefore runs against the rules the server enforces (a reason for an override, an evidence check on
 * a decision) without a network. A call the server would refuse throws the same error message.
 */
export const createMemoryApi = () => {
  const sessions = new Map<string, SimulationSession>();
  const counts = { create: 0, advance: 0 };

  const scenario = (id: string) => {
    const found = getScenario(id);
    if (!found) throw new Error(`Unknown scenario ${id}`);
    return found;
  };
  const read = (id: string) => {
    const session = sessions.get(id);
    if (!session) throw new Error(`Unknown session ${id}`);
    return session;
  };
  const update = async (id: string, change: (session: SimulationSession) => SimulationSession) => {
    const next = change(read(id));
    sessions.set(id, next);
    return structuredClone(next);
  };

  const api = {
    async createSession(scenarioId: string) {
      counts.create++;
      const session = createSession(scenario(scenarioId));
      sessions.set(session.id, session);
      return structuredClone(session);
    },
    async scenario(id: string) { return structuredClone(scenario(id)); },
    async scenarios() { return scenarios.map(({ steps, ...summary }) => ({ ...summary, stepCount: steps.length })); },
    async session(id: string) { return structuredClone(read(id)); },
    async sessions(limit = 50, offset = 0) {
      return [...sessions.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(offset, offset + limit).map(summariseSimulation);
    },
    async advance(id: string) {
      counts.advance++;
      return update(id, session => advanceSession(session, scenario(session.scenarioId)));
    },
    confirmFact: (id: string, key: string, value: string, role: Parameters<typeof confirmFact>[3], review?: Parameters<typeof confirmFact>[4]) =>
      update(id, session => confirmFact(session, key, value, role, review)),
    verifyLocation: (id: string, candidateId: string, role: Parameters<typeof verifyLocation>[2]) =>
      update(id, session => verifyLocation(session, candidateId, role)),
    approveDispatch: (id: string, unitId: string, role: Parameters<typeof approveDispatch>[1], overrideReason?: string, expectedAuditId?: string) =>
      update(id, session => approveDispatch(session, role, unitId, overrideReason, expectedAuditId)),
    rejectDispatch: (id: string, reason: string, role: Parameters<typeof rejectDispatch>[2], expectedAuditId?: string) =>
      update(id, session => rejectDispatch(session, reason, role, expectedAuditId)),
    updateRecord: (id: string, changes: Parameters<typeof updateRecord>[1], role: Parameters<typeof updateRecord>[2]) =>
      update(id, session => updateRecord(session, changes, role)),
    approveRecord: (id: string, review: Parameters<typeof approveRecord>[1]) => update(id, session => approveRecord(session, review)),
    setManual: (id: string, enabled: boolean) => update(id, session => setManualMode(session, enabled)),
    addManualTranscript: (id: string, text: string) => update(id, session => addManualTranscript(session, text)),
    addOperatorNote: (id: string, text: string) => update(id, session => addOperatorNote(session, text)),
    recordFallback: (id: string, action: Parameters<typeof recordFallbackAction>[1]) => update(id, session => recordFallbackAction(session, action)),
    async verifyAudit(id: string) {
      const session = read(id);
      return { verified: true, eventCount: session.audit.length, expectedHead: "0".repeat(64), storedHead: "0".repeat(64) };
    },
    async health() {
      return { status: "ok" as const, version: "test", database: { status: "ok" as const }, dependencies: [], liveTurnQueue: { inFlight: 0, waiting: 0 } };
    },
    async fleetConfiguration() { return { contacts: {} }; },
    async analytics() {
      return {
        activity: {
          generatedAt: new Date().toISOString(), dataMode: "synthetic" as const, source: "postgresql" as const,
          totalSessions: sessions.size, liveSessions: 0, completedSessions: 0, manualSessions: 0, dispatchApprovedSessions: 0,
          openGaps: 0, latencySamples: 0, latencyExceededSamples: 0, averageProcessingMs: null, daily: []
        },
        fabric: { status: "not-configured" as const }
      };
    }
  } satisfies ShiftApi & Record<string, unknown>;

  return { api, sessions, counts };
};
