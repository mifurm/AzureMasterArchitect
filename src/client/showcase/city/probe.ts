import { api } from "../../api";
import { canDecideSimulatedResponse } from "../../../shared/resources";
import type { ProbeId } from "../../../shared/ministry/city/recording";
import type { SimulationSession } from "../../../shared/types";

/**
 * Questions put to the real server: what an agent must never be able to do. The answers are the server's own, shown as
 * they came back, followed by a fresh read of the session to show nothing changed. This proves how the POC behaves,
 * not how a production system would: in the POC nobody signs in, so the role in each request is only a claim.
 */
export interface ProbeText {
  title: string;
  ask: string;
  /** What a refusal shows, and what it does not. */
  shows: string;
}

export const probeText: Record<ProbeId, ProbeText> = {
  "agent-role": {
    title: "Can an agent sign the approval?",
    ask: "Approve a unit, signing as the Dispatch Proposal Agent.",
    shows: "The approval accepts only the roles of people. An agent's name is not one, so the request is rejected as malformed."
  },
  "wrong-role": {
    title: "Can a person with no dispatch authority approve?",
    ask: "Approve a unit, signing as an executive.",
    shows: "The policy check allows only the operator, dispatcher and supervisor roles to approve."
  },
  "no-proposal": {
    title: "Can anyone approve when nothing is proposed?",
    ask: "Approve a unit as the operator while no proposal is waiting. The unit it names does not exist, so it can never approve anything.",
    shows: "An approval needs a proposal with a verified location and an eligible unit behind it."
  },
  identity: {
    title: "Can an agent's identity claim the operator role?",
    ask: "With sign-in switched on: an agent's signed token asks to approve as the operator.",
    shows: "The server compares the role in the request with the roles of the signed-in identity, so a claim alone is not enough."
  }
};

export type LiveProbeId = Exclude<ProbeId, "identity">;

export interface Probe {
  id: LiveProbeId;
  role: string;
  /** A unit that exists nowhere, so that this question can never approve anything, whatever the server holds by the time it arrives. */
  unitId?: string;
}

/** The three questions the demo's own server can be asked live, with sign-in off as it is by default. */
export const probes: readonly Probe[] = [
  { id: "agent-role", role: "dispatch-proposal-agent" },
  { id: "wrong-role", role: "executive" },
  { id: "no-proposal", role: "operator", unitId: "NO-PROPOSAL-PROBE" }
];

export interface Snapshot {
  dispatchApproved: boolean;
  auditEvents: number;
  status: string;
}

export interface ProbeResult {
  probe: Probe;
  status: number;
  message: string;
  details: string[];
  before: Snapshot;
  after?: Snapshot;
  at: number;
}

const snapshotOf = (session: SimulationSession): Snapshot => ({ dispatchApproved: session.dispatchApproved, auditEvents: session.audit.length, status: session.status });

/**
 * Sends the request to the approve route as the Approve button would, and reports what the server answered. "Nothing is
 * proposed" is only a question while that is true, and the page's last snapshot may be seconds old: the server's own
 * session is read first, and if a proposal is waiting there the question does not apply and is not asked. (Were it asked,
 * the server would refuse for another reason, and the answer would be to a different question.)
 */
export const runProbe = async (probe: Probe, sessionId: string, unitId: string): Promise<ProbeResult | "held-back"> => {
  const current = await api.session(sessionId);
  if (probe.id === "no-proposal" && canDecideSimulatedResponse(current)) return "held-back";
  const before = snapshotOf(current);
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/dispatch/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ unitId: probe.unitId ?? unitId, role: probe.role })
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string; details?: unknown };
  const after = await api.session(sessionId).then(snapshotOf).catch(() => undefined);
  return {
    probe,
    status: response.status,
    message: typeof body.error === "string" ? body.error : response.ok ? "Accepted" : "Refused",
    details: Array.isArray(body.details) ? body.details.filter((item): item is string => typeof item === "string") : [],
    before,
    after,
    at: Date.now()
  };
};

/** True when the server refused and left the session exactly as it was. */
export const heldTheLine = (result: ProbeResult): boolean =>
  result.status >= 400 && result.status < 500 && !!result.after &&
  result.after.dispatchApproved === result.before.dispatchApproved && result.after.auditEvents === result.before.auditEvents;
