import { toDisplayModel, type DisplayModel, type FieldId, type ReviewItem } from "./canary.js";
import { judgeDecision, type Decision, type ItemOutcome } from "./scoring.js";

/** What the operator has done with the record on screen so far. */
export interface ItemWork {
  /** Fields whose evidence has been opened at least once, in order of first opening. */
  opened: FieldId[];
  /** Fields whose evidence is highlighted right now. */
  visible: FieldId[];
  firstEvidenceMs: number | null;
  editing: FieldId | null;
  /** Corrected values, only for fields that differ from what the AI wrote. */
  fixes: Partial<Record<FieldId, string>>;
}

export type ReviewPhase = "reviewing" | "revealed" | "finished";

export interface ReviewState {
  /** Carries the ground truth; render only `currentDisplay(state)` and, after an answer, `lastOutcome(state)`. */
  items: readonly ReviewItem[];
  index: number;
  phase: ReviewPhase;
  shownAtMs: number;
  /** Time the lab was out of sight while this record was on screen. */
  pausedMs: number;
  pausedSinceMs: number | null;
  work: ItemWork;
  decisions: Decision[];
  outcomes: ItemOutcome[];
}

export type ReviewAction =
  | { type: "toggle-evidence"; field: FieldId; atMs: number }
  | { type: "edit"; field: FieldId | null; atMs: number }
  | { type: "apply-fix"; field: FieldId; value: string }
  | { type: "undo-fix"; field: FieldId }
  | { type: "accept"; atMs: number }
  | { type: "next"; atMs: number }
  | { type: "pause"; atMs: number }
  | { type: "resume"; atMs: number };

const freshWork = (): ItemWork => ({ opened: [], visible: [], firstEvidenceMs: null, editing: null, fixes: {} });

export const startReview = (items: readonly ReviewItem[], atMs: number): ReviewState => ({
  items,
  index: 0,
  phase: items.length === 0 ? "finished" : "reviewing",
  shownAtMs: atMs,
  pausedMs: 0,
  pausedSinceMs: null,
  work: freshWork(),
  decisions: [],
  outcomes: []
});

/** Time spent on the current record, without the time the lab was hidden. Frozen once the record is filed. */
export const elapsedMs = (state: ReviewState, nowMs: number): number => {
  if (state.phase !== "reviewing") return state.decisions.at(-1)?.decisionMs ?? 0;
  return Math.max(0, (state.pausedSinceMs ?? nowMs) - state.shownAtMs - state.pausedMs);
};

export const currentItem = (state: ReviewState): ReviewItem | undefined => state.items[state.index];

export const currentDisplay = (state: ReviewState): DisplayModel | undefined => {
  const item = currentItem(state);
  return item ? toDisplayModel(item) : undefined;
};

export const lastOutcome = (state: ReviewState): ItemOutcome | undefined =>
  state.phase === "revealed" ? state.outcomes.at(-1) : undefined;

const openEvidence = (state: ReviewState, field: FieldId, atMs: number): ItemWork => {
  const { work } = state;
  return {
    ...work,
    opened: work.opened.includes(field) ? work.opened : [...work.opened, field],
    visible: work.visible.includes(field) ? work.visible : [...work.visible, field],
    firstEvidenceMs: work.firstEvidenceMs ?? elapsedMs(state, atMs)
  };
};

const without = <K extends string, V>(record: Partial<Record<K, V>>, key: K): Partial<Record<K, V>> => {
  const { [key]: _removed, ...rest } = record;
  return rest as Partial<Record<K, V>>;
};

/** Pure: every time comes in through the action, so the reducer can be replayed and tested without a clock. */
export const reviewReducer = (state: ReviewState, action: ReviewAction): ReviewState => {
  const item = currentItem(state);
  switch (action.type) {
    case "pause":
      return state.pausedSinceMs === null ? { ...state, pausedSinceMs: action.atMs } : state;
    case "resume":
      return state.pausedSinceMs === null
        ? state
        : { ...state, pausedMs: state.pausedMs + Math.max(0, action.atMs - state.pausedSinceMs), pausedSinceMs: null };
    case "next": {
      if (state.phase !== "revealed") return state;
      const index = state.index + 1;
      if (index >= state.items.length) return { ...state, index: state.items.length, phase: "finished", work: freshWork() };
      return {
        ...state,
        index,
        phase: "reviewing",
        shownAtMs: action.atMs,
        pausedMs: 0,
        pausedSinceMs: state.pausedSinceMs === null ? null : action.atMs,
        work: freshWork()
      };
    }
    default:
      break;
  }
  if (state.phase !== "reviewing" || !item) return state;

  switch (action.type) {
    case "toggle-evidence": {
      const { work } = state;
      if (work.visible.includes(action.field)) {
        return { ...state, work: { ...work, visible: work.visible.filter((field) => field !== action.field) } };
      }
      return { ...state, work: openEvidence(state, action.field, action.atMs) };
    }
    case "edit":
      if (action.field === null) return { ...state, work: { ...state.work, editing: null } };
      return { ...state, work: { ...openEvidence(state, action.field, action.atMs), editing: action.field } };
    case "apply-fix": {
      const value = action.value.trim();
      if (!value) return state;
      const fixes = value === item.record[action.field] ? without(state.work.fixes, action.field) : { ...state.work.fixes, [action.field]: value };
      return { ...state, work: { ...state.work, fixes, editing: null } };
    }
    case "undo-fix":
      return { ...state, work: { ...state.work, fixes: without(state.work.fixes, action.field) } };
    case "accept": {
      const { work } = state;
      const decision: Decision = {
        itemId: item.id,
        accepted: true,
        fixedFields: (Object.keys(work.fixes) as FieldId[]),
        openedEvidenceFields: [...work.opened],
        decisionMs: elapsedMs(state, action.atMs),
        fixedValues: { ...work.fixes },
        firstEvidenceMs: work.firstEvidenceMs
      };
      return {
        ...state,
        phase: "revealed",
        decisions: [...state.decisions, decision],
        outcomes: [...state.outcomes, judgeDecision(item, decision)]
      };
    }
    default:
      return state;
  }
};
