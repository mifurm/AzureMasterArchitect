import type { Actor, AuditEvent, SimulationSession } from "../../types.js";
import { canDecideSimulatedResponse } from "../../resources.js";
import { agentForActor, cityAgents, type CityAgentId } from "./agents.js";

/**
 * What the running product has recorded about one call, read per agent. Nothing here is inferred or scored: every field
 * is either a count of items the session holds, the text of an item, or the state a gate is in. The city draws this and
 * nothing else, so what it shows can be checked against the session and its audit trail.
 */
export type Flow = "unknown" | "emergency" | "non-urgent";

export type AgentPhase =
  /** The call has not reached this agent yet. */
  | "standing-by"
  | "working"
  /** Its output waits for a person. */
  | "waiting-for-human"
  /** It stopped and the call went to a person. */
  | "handed-over"
  /** Manual mode: a person works by hand and the assistance is switched off, not stopped for danger. */
  | "paused"
  | "finished"
  /** This kind of call never needs it. */
  | "not-needed";

export interface AgentView {
  id: CityAgentId;
  phase: AgentPhase;
  /** Items this agent put in the session: transcript lines and facts, questions, ranked units, a draft, spoken script lines. */
  outputs: number;
  /** Things it did on its own that reached the caller without a person: the scripted lines of the non-urgent agent. */
  acts: number;
  awaits?: "confirmation" | "approval" | "review";
  /** The latest item it produced, as recorded. */
  last?: { kind: "line" | "fact" | "question" | "units" | "draft" | "script" | "stopped" | "decided" | "rejected"; text: string };
  counts: Record<string, number>;
  /** Raw audit events written under this agent's actor names. */
  events: readonly AuditEvent[];
}

export type OperatorPhase = "standing-by" | "listening" | "deciding" | "took-over" | "decided";
export type GatePhase = "idle" | "closed" | "waiting" | "open" | "rejected" | "manual";

/**
 * Why a person has the call. They are three different stories and the city tells them apart: the policy engine stopped an
 * agent (escalated), the person said no to the proposal (rejected), or assistance was switched off (manual).
 */
export type HandoverKind = "escalated" | "rejected" | "manual";

export interface Handover {
  kind: HandoverKind;
  /** What the product recorded when it happened: the policy ruling, the person's rejection with their own reason, or the manual-mode event. */
  event?: AuditEvent;
  /** The product's own warning for the call, when it has one (for example low speech confidence put the call into manual mode). */
  warning?: string;
}

export interface CityObservation {
  flow: Flow;
  /** Seconds into the call on the scenario's own clock (synthetic). */
  callSeconds: number;
  agents: Record<CityAgentId, AgentView>;
  operator: OperatorPhase;
  /** The dispatch barrier. It is open only when the session says a person approved. */
  gate: GatePhase;
  /** The unit the person approved, when they did. */
  approvedUnit?: string;
  record: "none" | "draft" | "accepted";
  /** Set while a person has the call for a reason other than the call having finished. */
  handover?: Handover;
  /** Audit events written by a person: the decisions. */
  decisions: readonly AuditEvent[];
  /** Audit events by an actor that is none of the five agents, a person or the policy engine. */
  system: readonly AuditEvent[];
}

export const humanActors: readonly Actor[] = ["Operator", "Dispatcher", "Supervisor"];

const isHuman = (event: AuditEvent): boolean => humanActors.includes(event.actor);

const callIsOpen = (session: SimulationSession): boolean =>
  session.workflowMode === "live" ? !session.callClosed : session.status === "active" || session.status === "awaiting-approval";

/** The unit a person approved: the approval event names it first ("MED-214 was explicitly approved by role operator ..."). */
export const approvedUnitOf = (session: SimulationSession): string | undefined => {
  const event = [...session.audit].reverse().find((item) => item.evidence === "human-approval-event");
  return event?.detail.match(/^(\S+) was explicitly approved/)?.[1];
};

export const flowOf = (session: SimulationSession): Flow => {
  if (session.nonUrgent || session.audit.some((event) => event.actor === "Non-Urgent Contact Agent")) return "non-urgent";
  return session.stepIndex >= 0 || session.transcript.length > 0 ? "emergency" : "unknown";
};

/**
 * The units the dispatch agent has put forward. A live call holds the whole fleet from its first second, ranked for nothing;
 * its units count as proposed once the call has an incident to rank them for.
 */
export const proposedUnits = (session: SimulationSession): SimulationSession["resources"] =>
  session.workflowMode === "live" && !session.requiredCapabilities?.length ? [] : session.resources;

const clip = (text: string, length = 120): string => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);

export const observeSession = (session: SimulationSession): CityObservation => {
  const flow = flowOf(session);
  const open = callIsOpen(session);
  const escalated = session.status === "escalated";
  const closed = session.workflowMode === "live" && session.callClosed === true;
  // Manual mode pauses the agents and leaves the call with the person; a call that has ended is neither paused nor handed over.
  const manual = !closed && (session.manualMode === true || session.status === "manual");
  const eventsOf = (id: CityAgentId): AuditEvent[] => {
    const agent = cityAgents.find((candidate) => candidate.id === id)!;
    return session.audit.filter((event) => agent.audit.includes(event.actor));
  };
  const lastEvent = (matches: (event: AuditEvent) => boolean): AuditEvent | undefined => [...session.audit].reverse().find(matches);
  const rejection = session.dispatchRejected ? lastEvent((event) => event.evidence === "human-rejection-event") : undefined;
  // What Call Assist transcribed. A line the operator typed (a confirmed fact, a verified location, a note) is the operator's own.
  const heard = session.transcript.filter((line) => line.source !== "manual");
  // A live call's rulings name the line they judged. One that judged an earlier turn is not why the call is with a person now
  // (a caller asking for a person after an entry was blocked), so it is not quoted: the product's own warning says why.
  const lastLineId = heard.at(-1)?.id;
  const ofThisStop = (event: AuditEvent | undefined): AuditEvent | undefined =>
    session.workflowMode !== "live" || event?.evidence === lastLineId ? event : undefined;

  // Three different stories end with a person holding the call, and the city tells them apart. Rejecting a proposal puts the
  // product into manual mode too, but nothing stopped: the person said no.
  const handover: Handover | undefined = closed ? undefined
    : escalated ? {
      kind: "escalated",
      event: ofThisStop(lastEvent((event) => event.actor === "Safety Policy" && event.level === "blocked"))
        ?? ofThisStop(lastEvent((event) => event.actor === "Non-Urgent Contact Agent" && (event.level === "warning" || event.level === "blocked"))),
      warning: session.warning
    }
      : manual && session.dispatchRejected ? { kind: "rejected", event: rejection, warning: session.warning }
        : manual ? { kind: "manual", event: lastEvent((event) => event.action === "Manual mode enabled"), warning: session.warning }
          : undefined;

  const gate: GatePhase = session.dispatchApproved ? "open"
    : session.dispatchRejected ? "rejected"
      : session.manualMode ? "manual"
        : session.resources.length === 0 ? "idle"
          : canDecideSimulatedResponse(session) ? "waiting" : "closed";
  const approvedUnit = session.dispatchApproved ? approvedUnitOf(session) : undefined;
  const proposed = proposedUnits(session);

  const spoken = session.transcript.filter((line) => line.speaker === "Automated service");
  const toConfirm = session.facts.filter((fact) => fact.status !== "confirmed").length;
  const lastLine = heard.at(-1);
  const lastFact = session.facts.at(-1);
  const nonUrgentEvents = eventsOf("nonurgent");
  const stopped = nonUrgentEvents.find((event) => event.level === "warning" || event.level === "blocked");
  const recommended = proposed.find((unit) => unit.recommended);
  const recordState: CityObservation["record"] = session.record ? (session.record.status === "approved" ? "accepted" : "draft") : "none";

  const notNeeded = (id: CityAgentId): boolean => {
    if (flow === "unknown") return false;
    if (id === "nonurgent") return flow !== "non-urgent";
    // A contact the non-urgent agent is handling never needs them; once it hands the call to a person, they are on hand for that person.
    if (id === "triage" || id === "dispatch") return flow === "non-urgent" && !escalated;
    if (id === "assist") return flow === "non-urgent" && !escalated;
    return false;
  };

  // In a non-urgent flow the transcript and the facts belong to the non-urgent agent's script, not to Call Assist.
  const ownsCall = flow !== "non-urgent";
  const assist: AgentView = {
    id: "assist",
    phase: notNeeded("assist") ? "not-needed" : !ownsCall || heard.length === 0 ? "standing-by" : manual ? "paused" : open ? "working" : "finished",
    outputs: ownsCall ? heard.length + session.facts.length : 0,
    acts: 0,
    awaits: ownsCall && toConfirm > 0 ? "confirmation" : undefined,
    last: !ownsCall ? undefined : lastFact ? { kind: "fact", text: `${lastFact.label}: ${lastFact.value}` }
      : lastLine ? { kind: "line", text: clip(lastLine.translated || lastLine.original) } : undefined,
    counts: {
      lines: ownsCall ? heard.length : 0,
      facts: ownsCall ? session.facts.length : 0,
      toConfirm: ownsCall ? toConfirm : 0,
      locations: session.locations.filter((item) => item.verified).length,
      // The lowest confidence the scenario recorded on any line or fact, in percent (synthetic: set by the scenario, not measured).
      lowestConfidence: ownsCall && (heard.length || session.facts.length)
        ? Math.round(Math.min(...heard.map((line) => line.confidence), ...session.facts.map((fact) => fact.confidence)) * 100) : 0
    },
    events: eventsOf("assist")
  };

  const question = session.guidance.at(-1);
  const triage: AgentView = {
    id: "triage",
    phase: notNeeded("triage") ? "not-needed" : session.guidance.length === 0 ? "standing-by" : manual ? "paused" : open ? "working" : "finished",
    outputs: session.guidance.length,
    acts: 0,
    last: question ? { kind: "question", text: question.question } : undefined,
    counts: { questions: session.guidance.length },
    events: eventsOf("triage")
  };

  const nonurgent: AgentView = {
    id: "nonurgent",
    phase: notNeeded("nonurgent") ? "not-needed"
      : flow === "unknown" ? "standing-by"
        : escalated || stopped ? "handed-over"
          : manual ? "paused"
            : session.status === "completed" ? "finished" : "working",
    outputs: spoken.length,
    acts: spoken.length,
    last: stopped ? { kind: "stopped", text: stopped.action }
      : spoken.length ? { kind: "script", text: clip(spoken[spoken.length - 1].original) } : undefined,
    counts: { spoken: spoken.length },
    events: nonUrgentEvents
  };

  const dispatch: AgentView = {
    id: "dispatch",
    phase: notNeeded("dispatch") ? "not-needed"
      : gate === "waiting" ? "waiting-for-human"
        : gate === "open" || gate === "rejected" ? "finished"
          : proposed.length === 0 ? "standing-by"
            : manual ? "paused" : closed ? "standing-by" : "working",
    outputs: proposed.length,
    acts: 0,
    awaits: gate === "waiting" ? "approval" : undefined,
    last: gate === "open" ? { kind: "decided", text: approvedUnit ?? "Approved" }
      : gate === "rejected" ? { kind: "rejected", text: clip(rejection?.detail ?? "Rejected") }
        : recommended ? { kind: "units", text: `${recommended.label} · ETA ${recommended.etaMinutes} min` } : undefined,
    counts: { units: proposed.length, eligible: proposed.filter((unit) => unit.eligible).length },
    events: eventsOf("dispatch")
  };

  const record: AgentView = {
    id: "record",
    phase: recordState === "none" ? "standing-by" : recordState === "accepted" ? "finished" : "waiting-for-human",
    outputs: session.record ? 1 : 0,
    acts: 0,
    awaits: recordState === "draft" ? "review" : undefined,
    last: session.record ? { kind: "draft", text: `${session.record.completeness}%` } : undefined,
    counts: { drafts: session.record ? 1 : 0, toConfirm: session.record?.unconfirmedFields.length ?? 0, completeness: session.record?.completeness ?? 0 },
    events: eventsOf("record")
  };

  // The person is asked twice in an emergency: to decide on the dispatch, then to review the record the agent drafted. A contact the
  // non-urgent agent finished on its own needed nobody in the call, but the record it drafted still waits for a person to accept it.
  const decided = session.dispatchApproved || session.dispatchRejected;
  const reviewing = recordState === "draft" && (
    (flow === "emergency" && decided) || (flow === "non-urgent" && !handover && session.status === "completed")
  );
  // A live call has no step index: it has begun when something has been said. A person who rejected the proposal still has the
  // record to review; one who took the call over (an escalation, or manual mode) holds it until they decide.
  const operator: OperatorPhase = flow === "unknown" ? "standing-by"
    : handover?.kind === "escalated" ? "took-over"
      : gate === "waiting" || reviewing ? "deciding"
        : handover && handover.kind !== "rejected" ? "took-over"
          : decided ? "decided"
            : flow === "non-urgent" || closed ? "standing-by" : "listening";

  return {
    flow,
    callSeconds: Math.max(0, ...heard.map((line) => line.atSeconds + (line.durationSeconds ?? 0))),
    agents: { assist, triage, nonurgent, dispatch, record },
    operator,
    gate,
    approvedUnit,
    record: recordState,
    handover,
    decisions: session.audit.filter(isHuman),
    system: session.audit.filter((event) => event.actor === "System" || (event.actor !== "Safety Policy" && !isHuman(event) && !agentForActor(event.actor)))
  };
};
