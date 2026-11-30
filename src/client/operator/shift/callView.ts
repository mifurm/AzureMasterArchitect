import { canDecideSimulatedResponse, rankResponseUnits } from "../../../shared/resources";
import type {
  AuditEvent, Fact, Guidance, IncidentRecord, LocationCandidate, ResponseUnit, Scenario, SimulationSession, TranscriptLine
} from "../../../shared/types";
import { incidentNumber, type ShiftCall } from "./model";
import { visibleTranscript } from "./playback";
import type { CallRuntime } from "./store";

/** The order the operator works in, after the way 112.fi describes a call: where, what, who. */
export type FactGroupId = "location" | "event" | "people";

const locationKeys = new Set(["location", "apartment"]);
const peopleKeys = new Set(["caller", "callback", "patient", "caller-certainty"]);

export const factGroupOf = (key: string): FactGroupId =>
  locationKeys.has(key) ? "location" : peopleKeys.has(key) ? "people" : "event";

export interface FactView {
  fact: Fact;
  group: FactGroupId;
  /** Confirmed by a person in this call, as opposed to stated clearly enough for the assistant to mark it confirmed. */
  byOperator: boolean;
  /**
   * Where a settled fact comes from: the caller's own words, the line the call came in on (a callback number), the rest
   * of the call (the automated service), or the operator. Only an operator's confirmation is a person's decision.
   */
  origin: "assistant" | "caller" | "caller-id" | "line" | "operator";
}

export type Priority = "critical" | "urgent" | "standard" | "unassessed";
export type PhaseId = "receive" | "locate" | "assess" | "alert" | "close";
export type PhaseState = "done" | "current" | "todo" | "blocked";
export type Decision = "none" | "awaiting" | "blocked" | "approved" | "rejected" | "undecided";
/** Why a call is carried by hand with no proposal to decide: automation stopped, or the call offers none. */
export type ByHand = "escalated" | "no-proposal";

/** What the record's Response says after a human decision, written by the system and not by the operator. */
const decisionSentence = /^Proposal rejected by human |^\S+ approved by human /;
/** A value the record states as unknown is not a classification. */
const known = (value: string | undefined): string | undefined => (value && value !== "Not confirmed" ? value : undefined);

export interface CallView {
  call: ShiftCall;
  scenario?: Scenario;
  session?: SimulationSession;
  incidentNumber?: string;
  transcript: TranscriptLine[];
  factGroups: { id: FactGroupId; facts: FactView[] }[];
  /** Facts the assistant suggested that no one has confirmed, plus every conflict: what still needs the operator. */
  openFacts: number;
  /** Questions the protocol has already put to the operator, then the one required now. */
  askedGuidance: Guidance[];
  nextGuidance?: Guidance;
  locations: LocationCandidate[];
  verifiedLocation?: LocationCandidate;
  /** A person chose or confirmed the address, as opposed to the assistant matching a single candidate. */
  locationByOperator: boolean;
  /** An address the operator wrote into the record while none was verified. It is shown as written, never as a match. */
  writtenLocation?: string;
  /** Nothing waits on a verified address (no candidates, or the operator carries the call by hand), so the written one is the location. */
  locatedByHand: boolean;
  /** Units ranked by eligibility and arrival time, with the recommended one first. */
  units: ResponseUnit[];
  recommended?: ResponseUnit;
  decision: Decision;
  /** Why the proposal cannot be decided yet, when it cannot. */
  blockedBy?: "location" | "manual" | "no-unit";
  /** Set when the operator carries the response by hand and the assistant has nothing to propose. */
  byHand?: ByHand;
  /** The assistant is not working this call: the operator switched it off, or the policy layer stopped it. */
  assistOff: boolean;
  /** A contact the approved script contains: no unit is expected. */
  nonUrgent: boolean;
  /** What the operator wrote as the response, once they have; the sentence the system wrote after a decision does not count. */
  recordedResponse?: string;
  alertedUnitId?: string;
  record?: IncidentRecord;
  audit: AuditEvent[];
  priority: Priority;
  classification?: string;
  /** Priority and classification are the assistant's reading until the operator confirms the incident fact. */
  assessmentConfirmed: boolean;
  phases: { id: PhaseId; state: PhaseState }[];
  /** A safety notice from the policy layer, shown above the call. */
  warning?: string;
}

const priorityOf = (scenario: Scenario | undefined, session: SimulationSession | undefined): Priority => {
  if (!scenario || !session || session.stepIndex < 0) return "unassessed";
  return scenario.risk === "critical" ? "critical" : scenario.risk === "elevated" ? "urgent" : "standard";
};

/** The unit the operator alerted, read back from the audit trail (the server records who was approved, not a field). */
export const alertedUnit = (session: SimulationSession | undefined): string | undefined => {
  const event = [...(session?.audit ?? [])].reverse().find(item => item.action === "Simulated dispatch approved");
  return event?.detail.match(/^(\S+) was explicitly approved/)?.[1];
};

/** A unit this shift has already alerted to another incident: which one, when, and whether that incident is still open. */
export interface UnitElsewhere { incident: string; at: string; open: boolean }

/**
 * The units alerted on this shift by calls other than this one. The scenarios bring their own proposals, so the same unit
 * can be recommended again; nothing here withdraws it (the operator decides), but what the shift already knows is said.
 * When a unit was alerted more than once, the latest alert is the one reported.
 */
export const unitsAlertedElsewhere = (
  calls: readonly ShiftCall[],
  runtime: Readonly<Record<string, CallRuntime | undefined>>,
  exceptCallId: string
): Map<string, UnitElsewhere> => {
  const found = new Map<string, UnitElsewhere>();
  for (const call of calls) {
    const session = runtime[call.id]?.session;
    if (call.id === exceptCallId || !session) continue;
    const unit = alertedUnit(session);
    const event = [...session.audit].reverse().find(item => item.action === "Simulated dispatch approved");
    if (!unit || !event) continue;
    const earlier = found.get(unit);
    if (earlier && Date.parse(earlier.at) > Date.parse(event.timestamp)) continue;
    found.set(unit, { incident: incidentNumber(session.createdAt, session.id), at: event.timestamp, open: call.state !== "closed" });
  }
  return found;
};

/** Everything a layout needs to draw one call, derived from the shift's state. Pure: no I/O, no time. */
export const buildCallView = (call: ShiftCall, runtime: CallRuntime | undefined): CallView => {
  const session = runtime?.session;
  const scenario = runtime?.scenario;
  const facts = (session?.facts ?? []).map(fact => {
    const byOperator = fact.sourceLineId.startsWith("operator-");
    const speaker = session?.transcript.find(line => line.id === fact.sourceLineId)?.speaker;
    const origin: FactView["origin"] = byOperator ? "operator" : fact.status !== "confirmed" ? "assistant"
      : fact.key === "callback" && speaker !== "Caller" ? "caller-id" : speaker && speaker !== "Caller" ? "line" : "caller";
    return { fact, group: factGroupOf(fact.key), byOperator, origin };
  });
  const groups: FactGroupId[] = ["location", "event", "people"];
  const requiredCapabilities = session?.requiredCapabilities ?? scenario?.requiredCapabilities ?? [];
  const units = rankResponseUnits(session?.resources ?? [], requiredCapabilities);
  const locations = session?.locations ?? [];
  const verified = locations.filter(location => location.verified);
  const verifiedLocation = verified.length === 1 ? verified[0] : undefined;

  const asked = scenario && session
    ? scenario.steps.slice(0, Math.max(0, session.stepIndex)).flatMap(step => step.guidance ?? [])
    : [];
  const currentGuidance = session?.guidance ?? [];
  const next = currentGuidance.find(item => item.mandatory) ?? currentGuidance[0];

  const approved = !!session?.dispatchApproved;
  const rejected = !!session?.dispatchRejected;
  const decidable = !!session && canDecideSimulatedResponse(session);
  const proposalExpected = !!session && (session.status === "awaiting-approval" || units.length > 0) && !approved && !rejected;
  const blockedBy: CallView["blockedBy"] = decidable || !proposalExpected ? undefined
    : session?.manualMode ? "manual"
      : !verifiedLocation ? "location"
        : !units.some(unit => unit.eligible) ? "no-unit" : undefined;
  // An incident closed over a proposal nobody decided says so, instead of going on asking for a decision that can no longer be made.
  const closed = call.state === "closed";
  const undecided = closed && proposalExpected;
  const decision: Decision = approved ? "approved" : rejected ? "rejected" : undecided ? "undecided" : decidable ? "awaiting" : blockedBy ? "blocked" : "none";

  // Some calls have nothing for the assistant to propose: automation stopped, or the script never offers a unit. Whatever
  // the operator does about them they do by hand, and the screen has to say so instead of promising a proposal.
  const escalated = session?.status === "escalated";
  const nonUrgent = scenario?.kind === "non-urgent" && !escalated;
  const proposalPossible = !!scenario && (scenario.steps.some(step => !!step.resources?.length) || !!scenario.unitsAfterLocation?.length);
  const byHand: ByHand | undefined = !session || session.stepIndex < 0 || approved || rejected ? undefined
    : escalated ? "escalated"
      : scenario && !nonUrgent && !proposalPossible && units.length === 0 ? "no-proposal" : undefined;
  const record = session?.record;
  const recordedResponse = record?.operatorEditedFields?.includes("response") && !decisionSentence.test(record.response) ? record.response : undefined;
  const assistOff = !!session?.manualMode || escalated;
  const writtenLocation = !verifiedLocation && record?.operatorEditedFields?.includes("location") ? known(record.location) : undefined;
  const locatedByHand = !!writtenLocation && (locations.length === 0 || assistOff);

  const openFacts = facts.filter(({ fact }) => fact.status !== "confirmed").length;
  const located = !!verifiedLocation;
  const phases: CallView["phases"] = (() => {
    const receive: PhaseState = session && session.stepIndex >= 0 ? "done" : "current";
    // A contact that needs no unit has no address to find either: Locate says so rather than staying "in progress".
    const locate: PhaseState = located || locatedByHand ? "done" : nonUrgent ? "todo" : receive === "done" ? "current" : "todo";
    const finished = closed || call.state === "ended";
    const assess: PhaseState = finished || (located && facts.length > 0 && openFacts === 0) ? "done" : located || facts.length > 0 ? "current" : "todo";
    const alert: PhaseState = approved ? "done" : rejected || byHand || undecided ? "blocked" : decision === "awaiting" ? "current" : decision === "blocked" ? "blocked" : "todo";
    const close: PhaseState = closed ? "done" : call.state === "ended" ? "current" : "todo";
    return [
      { id: "receive", state: receive }, { id: "locate", state: locate }, { id: "assess", state: assess },
      { id: "alert", state: alert }, { id: "close", state: close }
    ];
  })();

  return {
    call,
    scenario,
    session,
    incidentNumber: session ? incidentNumber(session.createdAt, session.id) : undefined,
    transcript: visibleTranscript(session?.transcript ?? [], runtime?.spoken ?? []),
    factGroups: groups.map(id => ({ id, facts: facts.filter(item => item.group === id) })).filter(group => group.facts.length),
    openFacts,
    askedGuidance: asked.filter((item, index) => asked.findIndex(other => other.id === item.id) === index && item.id !== next?.id),
    nextGuidance: next,
    locations,
    verifiedLocation,
    locationByOperator: (session?.audit ?? []).some(event => event.action === "Location explicitly verified"),
    writtenLocation,
    locatedByHand,
    units,
    recommended: units.find(unit => unit.recommended),
    decision,
    blockedBy,
    byHand,
    assistOff,
    nonUrgent,
    recordedResponse,
    alertedUnitId: alertedUnit(session),
    record,
    audit: session?.audit ?? [],
    priority: priorityOf(scenario, session),
    classification: known(record?.classification) ?? session?.facts.find(fact => fact.key === "incident")?.value,
    assessmentConfirmed: facts.some(({ fact }) => fact.key === "incident" && fact.status === "confirmed") || session?.record?.status === "approved" || closed,
    phases,
    warning: session?.warning
  };
};
