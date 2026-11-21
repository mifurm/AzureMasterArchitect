import { wilsonInterval } from "../core/rng.js";

/**
 * The autonomy policy of the AI assistant, task by task. Levels: L0 observe, L1 recommend, L2 act with operator approval,
 * L3 act and inform. A task has a policy cap (structural: no role can exceed it), a ceiling a supervisor may lower or
 * raise up to the cap, and a current level that people set up to the ceiling. Everything here is immutable: every
 * function returns a new state with the audit trail extended, and denied attempts are logged too.
 */
export type AutonomyLevel = "L0" | "L1" | "L2" | "L3";

export const levels: readonly AutonomyLevel[] = ["L0", "L1", "L2", "L3"];

export const levelRank = (level: AutonomyLevel): number => levels.indexOf(level);
export const minLevel = (a: AutonomyLevel, b: AutonomyLevel): AutonomyLevel => (levelRank(a) <= levelRank(b) ? a : b);
export const lowerLevel = (level: AutonomyLevel): AutonomyLevel => levels[Math.max(0, levelRank(level) - 1)];

export const levelInfo: Record<AutonomyLevel, { label: string; meaning: string }> = {
  L0: { label: "Observe", meaning: "The AI works silently in the background. Nothing is shown to the operator or the caller." },
  L1: { label: "Recommend", meaning: "The AI shows its output to the operator. The operator decides and acts." },
  L2: { label: "Act with operator approval", meaning: "The AI prepares the action. It happens only after an operator approves it." },
  L3: { label: "Act and inform", meaning: "The AI acts on its own and tells the operator. The operator can take control back at any moment." }
};

export type TaskId =
  | "language-identification"
  | "translation"
  | "fact-extraction"
  | "location-proposal"
  | "guideline-suggestion"
  | "dispatch-proposal"
  | "non-urgent-redirect"
  | "incident-record-draft"
  | "caller-facing-speech";

export const taskIds: readonly TaskId[] = [
  "language-identification", "translation", "fact-extraction", "location-proposal", "guideline-suggestion",
  "dispatch-proposal", "non-urgent-redirect", "incident-record-draft", "caller-facing-speech"
];

export interface TaskInfo {
  id: TaskId;
  label: string;
  summary: string;
  atL1: string;
  /** What the AI prepares at L2; the task never reaches L2 when `cap` is L1. */
  atL2: string;
  atL3?: string;
  /** Highest level the policy allows, whoever asks. For the non-urgent redirect it is L3 only while the classifier policy allows containment. */
  cap: AutonomyLevel;
  capRationale: string;
  defaultLevel: AutonomyLevel;
  /** Short description of the synthetic example work item shown for this task. */
  work: string;
}

export const taskInfo: Record<TaskId, TaskInfo> = {
  "language-identification": {
    id: "language-identification", label: "Language identification",
    summary: "Detect which language the caller speaks.",
    atL1: "Shows the detected language to the operator.",
    atL2: "Switches transcription and translation to that language once the operator confirms.",
    cap: "L2", defaultLevel: "L1", work: "Language route",
    capRationale: "Capped at L2: the AI may prepare the language route, a person confirms it."
  },
  translation: {
    id: "translation", label: "Translation",
    summary: "Translate what the caller says for the operator.",
    atL1: "Shows the translation beside the caller's own words.",
    atL2: "Files the translated line into the record once the operator has checked it.",
    cap: "L2", defaultLevel: "L1", work: "Translated caller line",
    capRationale: "Capped at L2: a translation that reaches the record is checked by a person first."
  },
  "fact-extraction": {
    id: "fact-extraction", label: "Fact extraction",
    summary: "Pull the address, callback number, age and incident out of the call.",
    atL1: "Shows the facts with their evidence.",
    atL2: "Prepares the facts for the record; each waits for the operator to confirm it.",
    cap: "L2", defaultLevel: "L2", work: "Facts for the record",
    capRationale: "Capped at L2: the AI prepares facts, a person confirms them."
  },
  "location-proposal": {
    id: "location-proposal", label: "Location proposal",
    summary: "Propose where the caller is.",
    atL1: "Shows candidate locations with their evidence.",
    atL2: "Prepares the location for the incident; the operator must verify it.",
    cap: "L2", defaultLevel: "L1", work: "Location proposal",
    capRationale: "Capped at L2: a person verifies the location before anything is sent there."
  },
  "guideline-suggestion": {
    id: "guideline-suggestion", label: "Guideline suggestion",
    summary: "Suggest which protocol question to ask next.",
    atL1: "Shows the suggestion; the operator asks the question.",
    atL2: "Not available: a guideline is advice for a person to read.",
    cap: "L1", defaultLevel: "L1", work: "Guideline suggestion",
    capRationale: "Capped at L1: a guideline is advice for a person to read. The AI never acts on it."
  },
  "dispatch-proposal": {
    id: "dispatch-proposal", label: "Dispatch proposal",
    summary: "Propose which response units to send.",
    atL1: "Shows ranked units; the operator dispatches.",
    atL2: "Prepares the dispatch; nothing is sent until an operator approves it.",
    cap: "L2", defaultLevel: "L2", work: "Dispatch proposal",
    capRationale: "Capped at L2: a human must approve every dispatch. No role can raise this cap, including a supervisor."
  },
  "non-urgent-redirect": {
    id: "non-urgent-redirect", label: "Non-urgent redirect",
    summary: "Send a wrong-number or non-emergency contact to the right service.",
    atL1: "Recommends the redirect; the operator decides.",
    atL2: "Prepares the redirect message; it is sent after an operator approves.",
    atL3: "Contains the contact on its own: asks the confirm question, reads the scripted redirect and tells the operator.",
    cap: "L2", defaultLevel: "L1", work: "Redirect message",
    capRationale: "Capped at L2 until the classifier policy allows containment: only a contained class, and never with an emergency indicator, may reach L3."
  },
  "incident-record-draft": {
    id: "incident-record-draft", label: "Incident record draft",
    summary: "Draft the incident record from the call.",
    atL1: "Shows a draft beside the call.",
    atL2: "Pre-fills the record; the operator reviews and files it.",
    cap: "L2", defaultLevel: "L2", work: "Record draft",
    capRationale: "Capped at L2: the AI drafts, a person reviews and files."
  },
  "caller-facing-speech": {
    id: "caller-facing-speech", label: "Caller-facing speech",
    summary: "Speak to the caller, translated or scripted.",
    atL1: "Suggests the wording; the operator speaks.",
    atL2: "Speaks the approved wording to the caller once the operator approves it.",
    cap: "L2", defaultLevel: "L1", work: "Message to the caller",
    capRationale: "Capped at L2: a human approves everything the AI says to a caller. No role can raise this cap."
  }
};

export type Actor = "operator" | "supervisor" | "system";

export interface ClassifierPolicy {
  /** A supervisor has approved containment: the classifier may finish a contact of a contained class when it shows no emergency indicator. */
  containmentApproved: boolean;
}

/** MODELLED policy parameters: to be set from pilot data. Rates above a threshold demote the task once enough cases stand behind them. */
export interface DemotionThresholds {
  /** Demote when more than this share of the AI's proposals are overridden by operators. */
  overrideRate: number;
  overrideMinProposals: number;
  /** Demote when operators miss more than this share of planted errors. */
  canaryMissRate: number;
  canaryMinPlanted: number;
}

export const defaultThresholds: DemotionThresholds = {
  overrideRate: 0.3,
  overrideMinProposals: 20,
  canaryMissRate: 0.25,
  canaryMinPlanted: 5
};

export type Because =
  | "above-policy-cap"
  | "above-ceiling"
  | "locked-after-demotion"
  | "supervisor-only"
  | "system-never-raises"
  | "silent-error-alarm"
  | "override-rate"
  | "canary-miss-rate"
  | "too-few-cases"
  | "already-at-floor"
  | "nothing-to-take-back"
  | "policy-withdrawn"
  | "ceiling-lowered";

export type AuditKind =
  | "level-raised"
  | "level-lowered"
  | "level-denied"
  | "take-back"
  | "ceiling-set"
  | "ceiling-denied"
  | "policy-set"
  | "policy-denied"
  | "thresholds-set"
  | "thresholds-denied"
  | "auto-demotion"
  | "demotion-held";

export interface AuditEvent {
  /** Position in the append-only trail, starting at 1. */
  seq: number;
  actor: Actor;
  kind: AuditKind;
  task?: TaskId;
  from?: AutonomyLevel;
  to?: AutonomyLevel;
  because?: Because[];
  /** Free text from the person, or the figures behind an automatic decision. */
  note?: string;
  evidence?: string[];
  /** Pending actions handed back to the human queue. */
  returned?: number;
  /** Executed actions left exactly as they are: nothing already done is undone. */
  leftInPlace?: number;
  /** Of those, the ones the AI carried out on its own, flagged for human review. */
  needsReview?: number;
  /** Only for policy events. */
  detail?: string;
}

export const isDenied = (event: AuditEvent): boolean => event.kind.endsWith("-denied");

export interface InFlightAction {
  id: string;
  task: TaskId;
  /** Synthetic call the action belongs to. */
  call: string;
  /** L2: waits for an operator to approve it. L3: runs by itself. */
  level: "L2" | "L3";
  status: "pending" | "executed" | "returned-to-human";
  /** Set when a take-back or demotion met an action that had already run. It is never undone. */
  afterTakeBack?: "left-in-place" | "needs-review";
}

export interface AutonomyState {
  levels: Record<TaskId, AutonomyLevel>;
  /** Highest level a supervisor allows per task. Never above the policy cap. */
  ceilings: Record<TaskId, AutonomyLevel>;
  classifierPolicy: ClassifierPolicy;
  thresholds: DemotionThresholds;
  /** Tasks demoted automatically. Only a supervisor can raise them again. */
  locked: readonly TaskId[];
  inFlight: readonly InFlightAction[];
  audit: readonly AuditEvent[];
  workCounter: number;
}

const perTask = <T>(build: (task: TaskId) => T): Record<TaskId, T> =>
  Object.fromEntries(taskIds.map((task) => [task, build(task)])) as Record<TaskId, T>;

/** The highest level the policy allows for a task, whoever asks. */
export const capOf = (state: AutonomyState, task: TaskId): AutonomyLevel =>
  task === "non-urgent-redirect" ? (state.classifierPolicy.containmentApproved ? "L3" : "L2") : taskInfo[task].cap;

export const ceilingOf = (state: AutonomyState, task: TaskId): AutonomyLevel => state.ceilings[task];

export interface Handback {
  task: TaskId;
  returnedToHuman: InFlightAction[];
  /** Executed actions above the new level. They stay as they are. */
  leftInPlace: InFlightAction[];
  /** The part of `leftInPlace` that the AI carried out without approval. */
  needsReview: InFlightAction[];
}

/** What happens to the work in flight when a task drops to `to`: pending actions go back to a person, executed ones are never undone. */
const handBack = (state: AutonomyState, task: TaskId, to: AutonomyLevel): { inFlight: InFlightAction[]; handback: Handback } => {
  const handback: Handback = { task, returnedToHuman: [], leftInPlace: [], needsReview: [] };
  const inFlight = state.inFlight.map((action): InFlightAction => {
    if (action.task !== task || levelRank(action.level) <= levelRank(to)) return action;
    if (action.status === "pending") {
      const moved: InFlightAction = { ...action, status: "returned-to-human" };
      handback.returnedToHuman.push(moved);
      return moved;
    }
    if (action.status === "executed" && action.afterTakeBack === undefined) {
      const kept: InFlightAction = { ...action, afterTakeBack: action.level === "L3" ? "needs-review" : "left-in-place" };
      handback.leftInPlace.push(kept);
      if (kept.afterTakeBack === "needs-review") handback.needsReview.push(kept);
      return kept;
    }
    return action;
  });
  return { inFlight, handback };
};

const withEvent = (state: AutonomyState, event: Omit<AuditEvent, "seq">): { state: AutonomyState; event: AuditEvent } => {
  const recorded: AuditEvent = { seq: state.audit.length + 1, ...event };
  return { state: { ...state, audit: [...state.audit, recorded] }, event: recorded };
};

const handbackFields = (handback: Handback): Pick<AuditEvent, "returned" | "leftInPlace" | "needsReview"> => ({
  returned: handback.returnedToHuman.length,
  leftInPlace: handback.leftInPlace.length,
  needsReview: handback.needsReview.length
});

/**
 * A few synthetic actions per task so that a take-back has something to hand back. Deterministic. With `only`, time passes
 * for those tasks alone.
 */
export const advanceWork = (state: AutonomyState, only: readonly TaskId[] = taskIds): AutonomyState => {
  let counter = state.workCounter;
  const inFlight: InFlightAction[] = [...state.inFlight];
  const add = (task: TaskId, level: "L2" | "L3") => {
    counter += 1;
    inFlight.push({ id: `work-${counter}`, task, call: `call-${100 + counter}`, level, status: "pending" });
  };
  const pending = (task: TaskId, level: "L2" | "L3") =>
    inFlight.filter((action) => action.task === task && action.level === level && action.status === "pending").length;

  for (const task of taskIds) {
    if (!only.includes(task)) continue;
    const level = state.levels[task];
    if (level === "L2" && pending(task, "L2") === 0) add(task, "L2");
    if (level === "L3") {
      const next = inFlight.findIndex((action) => action.task === task && action.level === "L3" && action.status === "pending");
      if (next >= 0) inFlight[next] = { ...inFlight[next], status: "executed" };
      while (pending(task, "L3") < 2) add(task, "L3");
    }
  }
  return { ...state, inFlight, workCounter: counter };
};

export const createAutonomyState = (): AutonomyState =>
  advanceWork({
    levels: perTask((task) => taskInfo[task].defaultLevel),
    ceilings: perTask((task) => taskInfo[task].cap),
    classifierPolicy: { containmentApproved: false },
    thresholds: { ...defaultThresholds },
    locked: [],
    inFlight: [],
    audit: [],
    workCounter: 0
  });

export interface ChangeResult {
  state: AutonomyState;
  ok: boolean;
  /** False when nothing needed to change, for example when a task is already at the requested level. */
  changed: boolean;
  /** Why the change was refused. */
  denied?: { because: Because; cap?: AutonomyLevel; ceiling?: AutonomyLevel };
  event?: AuditEvent;
  handback?: Handback;
}

/** Why raising `task` to `level` would be refused, or null when it is allowed. Lowering is always allowed. */
export const whyNotRaise = (state: AutonomyState, task: TaskId, level: AutonomyLevel, actor: Actor): Because | null => {
  if (levelRank(level) <= levelRank(state.levels[task])) return null;
  if (actor === "system") return "system-never-raises";
  if (levelRank(level) > levelRank(capOf(state, task))) return "above-policy-cap";
  if (levelRank(level) > levelRank(ceilingOf(state, task))) return "above-ceiling";
  if (state.locked.includes(task) && actor !== "supervisor") return "locked-after-demotion";
  return null;
};

const lowerTo = (
  state: AutonomyState, task: TaskId, to: AutonomyLevel, actor: Actor,
  event: Pick<AuditEvent, "kind" | "because" | "note" | "evidence">
): ChangeResult => {
  const from = state.levels[task];
  const { inFlight, handback } = handBack(state, task, to);
  const lowered: AutonomyState = { ...state, levels: { ...state.levels, [task]: to }, inFlight };
  const recorded = withEvent(lowered, { actor, task, from, to, ...event, ...handbackFields(handback) });
  return { state: recorded.state, ok: true, changed: true, event: recorded.event, handback };
};

/** Set a task's level. Raising is checked against the policy cap, the supervisor's ceiling and any lock; lowering always works. */
export const setLevel = (state: AutonomyState, task: TaskId, level: AutonomyLevel, actor: Actor): ChangeResult => {
  const from = state.levels[task];
  if (level === from) return { state, ok: true, changed: false };
  if (levelRank(level) < levelRank(from)) return lowerTo(state, task, level, actor, { kind: "level-lowered" });

  const because = whyNotRaise(state, task, level, actor);
  if (because) {
    const recorded = withEvent(state, { actor, kind: "level-denied", task, from, to: level, because: [because] });
    return {
      state: recorded.state, ok: false, changed: false, event: recorded.event,
      denied: { because, cap: capOf(state, task), ceiling: ceilingOf(state, task) }
    };
  }
  const raised: AutonomyState = {
    ...state,
    levels: { ...state.levels, [task]: level },
    locked: state.locked.filter((locked) => locked !== task)
  };
  const recorded = withEvent(raised, { actor, kind: "level-raised", task, from, to: level });
  return { state: recorded.state, ok: true, changed: true, event: recorded.event };
};

export interface TakeBackResult extends ChangeResult {
  task: TaskId;
  from: AutonomyLevel;
  to: AutonomyLevel;
}

/**
 * Instant take-back: the task drops to L1 (recommend only) and stays there until a person raises it. It never raises a task
 * that is already below L1. Pending actions go back to the human queue; executed actions are left as they are, and the
 * audit event says how many.
 */
export const takeBack = (state: AutonomyState, task: TaskId, actor: Actor, reason = ""): TakeBackResult => {
  const from = state.levels[task];
  const to = minLevel(from, "L1");
  const note = reason.trim() || undefined;
  if (to === from) {
    const recorded = withEvent(state, {
      actor, kind: "take-back", task, from, to, because: ["nothing-to-take-back"], ...(note ? { note } : {}),
      returned: 0, leftInPlace: 0, needsReview: 0
    });
    return { state: recorded.state, ok: true, changed: false, event: recorded.event, task, from, to };
  }
  const result = lowerTo(state, task, to, actor, { kind: "take-back", ...(note ? { note } : {}) });
  return { ...result, task, from, to };
};

export interface TakeBackAllResult {
  state: AutonomyState;
  results: TakeBackResult[];
}

/** Take back every task at once. Each task that was above L1 gets its own audit event; if none was, one event records the attempt. */
export const takeBackAll = (state: AutonomyState, actor: Actor, reason = ""): TakeBackAllResult => {
  let current = state;
  const results: TakeBackResult[] = [];
  for (const task of taskIds) {
    const level = current.levels[task];
    if (levelRank(level) <= levelRank("L1")) {
      results.push({ state: current, ok: true, changed: false, task, from: level, to: level });
      continue;
    }
    const result = takeBack(current, task, actor, reason);
    current = result.state;
    results.push(result);
  }
  if (!results.some((result) => result.changed)) {
    const note = reason.trim() || undefined;
    current = withEvent(current, {
      actor, kind: "take-back", because: ["nothing-to-take-back"], ...(note ? { note } : {}),
      returned: 0, leftInPlace: 0, needsReview: 0
    }).state;
  }
  return { state: current, results };
};

/** Lower or raise the supervisor's ceiling for a task. Only a supervisor may, and never above the policy cap. */
export const setCeiling = (state: AutonomyState, task: TaskId, level: AutonomyLevel, actor: Actor): ChangeResult => {
  const from = state.ceilings[task];
  const deny = (because: Because): ChangeResult => {
    const recorded = withEvent(state, { actor, kind: "ceiling-denied", task, from, to: level, because: [because] });
    return { state: recorded.state, ok: false, changed: false, event: recorded.event, denied: { because, cap: capOf(state, task) } };
  };
  if (actor !== "supervisor") return deny("supervisor-only");
  if (levelRank(level) > levelRank(capOf(state, task))) return deny("above-policy-cap");
  if (level === from) return { state, ok: true, changed: false };

  const set = withEvent({ ...state, ceilings: { ...state.ceilings, [task]: level } }, { actor, kind: "ceiling-set", task, from, to: level });
  if (levelRank(state.levels[task]) <= levelRank(level)) return { state: set.state, ok: true, changed: true, event: set.event };
  const lowered = lowerTo(set.state, task, level, "system", { kind: "level-lowered", because: ["ceiling-lowered"] });
  return { ...lowered, event: set.event };
};

/** Approve or withdraw containment in the classifier policy. Withdrawing it pulls the non-urgent redirect back to L2. */
export const setClassifierPolicy = (state: AutonomyState, containmentApproved: boolean, actor: Actor): ChangeResult => {
  const task: TaskId = "non-urgent-redirect";
  if (actor !== "supervisor") {
    const recorded = withEvent(state, { actor, kind: "policy-denied", task, because: ["supervisor-only"], detail: "classifier-containment" });
    return { state: recorded.state, ok: false, changed: false, event: recorded.event, denied: { because: "supervisor-only" } };
  }
  if (state.classifierPolicy.containmentApproved === containmentApproved) return { state, ok: true, changed: false };
  const changed: AutonomyState = { ...state, classifierPolicy: { containmentApproved } };
  const recorded = withEvent(changed, {
    actor, kind: "policy-set", task, detail: containmentApproved ? "containment-approved" : "containment-withdrawn"
  });
  if (containmentApproved) return { state: recorded.state, ok: true, changed: true, event: recorded.event };

  let next = recorded.state;
  if (levelRank(next.ceilings[task]) > levelRank("L2")) next = { ...next, ceilings: { ...next.ceilings, [task]: "L2" } };
  if (levelRank(next.levels[task]) > levelRank("L2")) {
    const lowered = lowerTo(next, task, "L2", "system", { kind: "level-lowered", because: ["policy-withdrawn"] });
    return { ...lowered, event: recorded.event };
  }
  return { state: next, ok: true, changed: true, event: recorded.event };
};

const validThresholds = (patch: Partial<DemotionThresholds>): boolean =>
  Object.entries(patch).every(([key, value]) => {
    if (typeof value !== "number" || Number.isNaN(value)) return false;
    return key === "overrideRate" || key === "canaryMissRate" ? value >= 0 && value <= 1 : value >= 1;
  });

/** Change the demotion thresholds. Only a supervisor may. */
export const setThresholds = (state: AutonomyState, patch: Partial<DemotionThresholds>, actor: Actor): ChangeResult => {
  if (actor !== "supervisor") {
    const recorded = withEvent(state, { actor, kind: "thresholds-denied", because: ["supervisor-only"] });
    return { state: recorded.state, ok: false, changed: false, event: recorded.event, denied: { because: "supervisor-only" } };
  }
  if (!validThresholds(patch)) throw new RangeError("Rates must lie in [0, 1] and minimum case counts must be at least 1");
  const recorded = withEvent(
    { ...state, thresholds: { ...state.thresholds, ...patch } },
    { actor, kind: "thresholds-set", detail: Object.keys(patch).join(",") }
  );
  return { state: recorded.state, ok: true, changed: true, event: recorded.event };
};

/** One task's monitored figures. */
export interface TaskReading {
  /** The live silent-error alarm: a wrong fact that nothing flagged reached an operator's screen. */
  silentErrorAlarm?: boolean;
  /** Operators overrode `overridden` of `proposals` proposals. */
  override?: { overridden: number; proposals: number };
  /** Operators missed `missed` of `planted` planted errors. */
  canary?: { missed: number; planted: number };
}

export type Readings = Partial<Record<TaskId, TaskReading>>;

export interface Demotion {
  task: TaskId;
  from: AutonomyLevel;
  to: AutonomyLevel;
  because: Because[];
  evidence: string[];
  handback: Handback;
}

export interface DemotionResult {
  state: AutonomyState;
  demotions: Demotion[];
  /** Readings that did not demote: too few cases, or the task was already at L0. */
  held: { task: TaskId; because: Because; evidence: string[] }[];
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;

const describeRate = (label: string, successes: number, total: number, threshold: number): string => {
  const { value, low, high } = wilsonInterval(successes, total);
  return `${label}: ${successes} of ${total} (${percent(value)}, 95% interval ${percent(low)}–${percent(high)}), threshold ${percent(threshold)}`;
};

/**
 * Demote a task by one level when a monitored metric breaches its threshold, and say why in the audit. The silent-error alarm
 * demotes at once. A rate demotes only when enough cases stand behind it; a breach on too few cases is logged and held.
 * The demoted task is locked: only a supervisor can raise it again.
 */
export const autoDemote = (state: AutonomyState, readings: Readings): DemotionResult => {
  let current = state;
  const demotions: Demotion[] = [];
  const held: DemotionResult["held"] = [];
  const { thresholds } = state;

  for (const task of taskIds) {
    const reading = readings[task];
    if (!reading) continue;
    const because: Because[] = [];
    const evidence: string[] = [];
    const thin: string[] = [];

    if (reading.silentErrorAlarm) {
      because.push("silent-error-alarm");
      evidence.push("Silent-error alarm: a wrong fact that nothing flagged reached an operator.");
    }
    if (reading.override && reading.override.proposals > 0) {
      const { proposals } = reading.override;
      const overridden = Math.min(Math.max(reading.override.overridden, 0), proposals);
      if (overridden / proposals > thresholds.overrideRate) {
        const text = describeRate("Proposals overridden", overridden, proposals, thresholds.overrideRate);
        if (proposals >= thresholds.overrideMinProposals) {
          because.push("override-rate");
          evidence.push(text);
        } else {
          thin.push(`${text}; at least ${thresholds.overrideMinProposals} proposals are needed`);
        }
      }
    }
    if (reading.canary && reading.canary.planted > 0) {
      const { planted } = reading.canary;
      const missed = Math.min(Math.max(reading.canary.missed, 0), planted);
      if (missed / planted > thresholds.canaryMissRate) {
        const text = describeRate("Planted errors missed", missed, planted, thresholds.canaryMissRate);
        if (planted >= thresholds.canaryMinPlanted) {
          because.push("canary-miss-rate");
          evidence.push(text);
        } else {
          thin.push(`${text}; at least ${thresholds.canaryMinPlanted} planted errors are needed`);
        }
      }
    }

    const from = current.levels[task];
    if (because.length === 0) {
      if (thin.length > 0) {
        held.push({ task, because: "too-few-cases", evidence: thin });
        current = withEvent(current, { actor: "system", kind: "demotion-held", task, from, because: ["too-few-cases"], evidence: thin }).state;
      }
      continue;
    }
    if (from === "L0") {
      held.push({ task, because: "already-at-floor", evidence });
      current = withEvent(current, { actor: "system", kind: "demotion-held", task, from, to: from, because: ["already-at-floor", ...because], evidence }).state;
      continue;
    }
    const to = lowerLevel(from);
    const lowered = lowerTo(
      { ...current, locked: current.locked.includes(task) ? current.locked : [...current.locked, task] },
      task, to, "system", { kind: "auto-demotion", because, evidence }
    );
    current = lowered.state;
    demotions.push({ task, from, to, because, evidence, handback: lowered.handback! });
  }
  return { state: current, demotions, held };
};

export interface RedirectContact {
  /** The classifier puts the contact in a class the policy allows it to finish (wrong authority, a spoken misdial). */
  containedClass: boolean;
  /** Any emergency indicator, in any language, anywhere in the contact. */
  emergencyIndicator: boolean;
}

/**
 * The level the non-urgent redirect really runs at for one contact. The configured level is a ceiling for the contact, never
 * a promise: an emergency indicator means L0 (a person takes over), an uncontained class means L1, and L3 needs the classifier policy.
 */
export const redirectLevelFor = (state: AutonomyState, contact: RedirectContact): AutonomyLevel => {
  const configured = state.levels["non-urgent-redirect"];
  if (contact.emergencyIndicator) return "L0";
  if (!contact.containedClass) return minLevel(configured, "L1");
  return minLevel(configured, capOf(state, "non-urgent-redirect"));
};
