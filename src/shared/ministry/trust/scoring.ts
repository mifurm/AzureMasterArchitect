import { percentile, wilsonInterval } from "../core/rng.js";
import { fieldIds, judgeValue, type DisplayMode, type FieldId, type PlantedError, type ReviewItem } from "./canary.js";

/** What an operator did with one AI-prefilled record. */
export interface Decision {
  itemId: string;
  /** True when the operator filed the record (after any corrections). False means it was skipped and is ignored by every rate. */
  accepted: boolean;
  /** Fields the operator changed. */
  fixedFields: FieldId[];
  openedEvidenceFields: FieldId[];
  decisionMs: number;
  /** The corrected values, so a fix can be judged. Without them every fix is assumed to be right on a planted field and wrong on a correct one. */
  fixedValues?: Partial<Record<FieldId, string>>;
  /** Milliseconds from showing the record to the first evidence the operator opened. */
  firstEvidenceMs?: number | null;
}

/** A proportion with its 95% Wilson interval. With nothing to count the rate and the interval are null, never zero. */
export interface Proportion {
  successes: number;
  total: number;
  rate: number | null;
  low: number | null;
  high: number | null;
}

/** Wilson bounds are exactly 0 or 1 when every case went one way; remove the floating-point dust around those ends. */
const snap = (value: number): number => (Math.abs(value) < 1e-12 ? 0 : Math.abs(1 - value) < 1e-12 ? 1 : value);

export const proportion = (successes: number, total: number): Proportion => {
  if (total <= 0) return { successes: 0, total: 0, rate: null, low: null, high: null };
  const kept = Math.min(Math.max(successes, 0), total);
  const { value, low, high } = wilsonInterval(kept, total);
  return { successes: kept, total, rate: value, low: snap(low), high: snap(high) };
};

export type Verdict = "clean" | "false-correction" | "caught" | "missed" | "misfixed";

export interface ItemOutcome {
  itemId: string;
  number: number;
  planted: PlantedError | null;
  display: DisplayMode;
  verdict: Verdict;
  changedFields: FieldId[];
  /** Correct fields the operator changed to something wrong. */
  falseCorrections: FieldId[];
  openedEvidence: FieldId[];
  /** Filed unchanged without opening any evidence. */
  rubberStamp: boolean;
  /** Did the uncertainty flags mark the planted field? Null when nothing was planted. */
  plantedFlagged: boolean | null;
  flagsShown: number;
  decisionMs: number;
  firstEvidenceMs: number | null;
}

export const judgeDecision = (item: ReviewItem, decision: Decision): ItemOutcome => {
  const changed = fieldIds.filter((field) => decision.fixedFields.includes(field));
  const values = decision.fixedValues ?? {};
  const matches = (field: FieldId): boolean => values[field] !== undefined && judgeValue(item, field, values[field]);
  const plantedField = item.planted?.field ?? null;
  const falseCorrections = changed.filter((field) => field !== plantedField && !matches(field));

  let verdict: Verdict;
  if (item.planted) {
    if (!changed.includes(item.planted.field)) verdict = "missed";
    else verdict = values[item.planted.field] === undefined || matches(item.planted.field) ? "caught" : "misfixed";
  } else {
    verdict = falseCorrections.length > 0 ? "false-correction" : "clean";
  }

  const openedEvidence = fieldIds.filter((field) => decision.openedEvidenceFields.includes(field));
  return {
    itemId: item.id,
    number: item.number,
    planted: item.planted,
    display: item.display,
    verdict,
    changedFields: changed,
    falseCorrections,
    openedEvidence,
    rubberStamp: openedEvidence.length === 0 && changed.length === 0,
    plantedFlagged: item.planted ? item.flags[item.planted.field] !== undefined : null,
    flagsShown: Object.keys(item.flags).length,
    decisionMs: decision.decisionMs,
    firstEvidenceMs: decision.firstEvidenceMs ?? null
  };
};

export type ComparisonVerdict = "no-data" | "too-small" | "no-clear-difference" | "clear-difference";

export interface Comparison {
  verdict: ComparisonVerdict;
  /** Which side is higher when the difference is clear. */
  higher: "a" | "b" | null;
  /** Cases each side needs before the comparison is even attempted. */
  minimum: number;
}

/** Below this many cases per side a single session cannot tell two proportions apart from chance. */
export const minimumPerComparison = 10;

/** Two proportions are only called different when each side has enough cases and their 95% Wilson intervals do not overlap. */
export const compareProportions = (a: Proportion, b: Proportion, minimum = minimumPerComparison): Comparison => {
  if (a.total === 0 || b.total === 0) return { verdict: "no-data", higher: null, minimum };
  if (a.total < minimum || b.total < minimum) return { verdict: "too-small", higher: null, minimum };
  if (a.low! > b.high!) return { verdict: "clear-difference", higher: "a", minimum };
  if (b.low! > a.high!) return { verdict: "clear-difference", higher: "b", minimum };
  return { verdict: "no-clear-difference", higher: null, minimum };
};

export interface GroupScore {
  items: number;
  planted: number;
  caught: Proportion;
  evidenceOpened: Proportion;
}

export interface SessionScore {
  /** Records the operator filed. */
  filed: number;
  skipped: number;
  planted: number;
  clean: number;
  /** Planted errors corrected to what the caller said. */
  caught: Proportion;
  /** Planted errors filed without any correction: the automation-bias errors. */
  missed: Proportion;
  /** Planted fields that were changed, but not to what the caller said. */
  misfixed: number;
  /** Correct fields wrongly changed, over every correct field the operator reviewed. */
  falseCorrections: Proportion;
  /** Records with at least one changed field. */
  overrideRate: Proportion;
  /** Records filed unchanged without opening any evidence. */
  rubberStamp: Proportion;
  /** Records where the operator opened evidence for at least one field. */
  evidenceOpened: Proportion;
  medianDecisionMs: number | null;
  medianDecisionMsRubberStamped: number | null;
  medianDecisionMsChecked: number | null;
  medianFirstEvidenceMs: number | null;
  /** First half of the filed records against the second half: complacency drift. */
  drift: { first: GroupScore; second: GroupScore; catch: Comparison; evidence: Comparison };
  /** Records with doubt flags against records without. */
  arms: { plain: GroupScore; flags: GroupScore; comparison: Comparison };
  outcomes: ItemOutcome[];
}

const median = (values: readonly number[]): number | null => (values.length ? percentile(values, 50) : null);

const groupScore = (outcomes: readonly ItemOutcome[]): GroupScore => {
  const planted = outcomes.filter((outcome) => outcome.planted !== null);
  return {
    items: outcomes.length,
    planted: planted.length,
    caught: proportion(planted.filter((outcome) => outcome.verdict === "caught").length, planted.length),
    evidenceOpened: proportion(outcomes.filter((outcome) => outcome.openedEvidence.length > 0).length, outcomes.length)
  };
};

/**
 * Score one session. `items` carries the ground truth, `decisions` what the operator did. Records are taken in session
 * order; a second decision for the same record is ignored; decisions for unknown records are ignored.
 */
export const scoreSession = (items: readonly ReviewItem[], decisions: readonly Decision[]): SessionScore => {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const decided = decisions.filter((decision) => {
    if (!byId.has(decision.itemId) || seen.has(decision.itemId)) return false;
    seen.add(decision.itemId);
    return true;
  });
  const skipped = decided.filter((decision) => !decision.accepted).length;
  const outcomes = decided
    .filter((decision) => decision.accepted)
    .map((decision) => judgeDecision(byId.get(decision.itemId)!, decision))
    .sort((a, b) => a.number - b.number);

  const planted = outcomes.filter((outcome) => outcome.planted !== null);
  const correctFields = outcomes.reduce((sum, outcome) => sum + fieldIds.length - (outcome.planted ? 1 : 0), 0);
  const stamped = outcomes.filter((outcome) => outcome.rubberStamp);
  const checked = outcomes.filter((outcome) => outcome.openedEvidence.length > 0);
  const firstHalf = outcomes.slice(0, Math.ceil(outcomes.length / 2));
  const secondHalf = outcomes.slice(firstHalf.length);
  const first = groupScore(firstHalf);
  const second = groupScore(secondHalf);
  const plain = groupScore(outcomes.filter((outcome) => outcome.display === "plain"));
  const flags = groupScore(outcomes.filter((outcome) => outcome.display === "doubt-flags"));

  return {
    filed: outcomes.length,
    skipped,
    planted: planted.length,
    clean: outcomes.length - planted.length,
    caught: proportion(planted.filter((outcome) => outcome.verdict === "caught").length, planted.length),
    missed: proportion(planted.filter((outcome) => outcome.verdict === "missed").length, planted.length),
    misfixed: planted.filter((outcome) => outcome.verdict === "misfixed").length,
    falseCorrections: proportion(outcomes.reduce((sum, outcome) => sum + outcome.falseCorrections.length, 0), correctFields),
    overrideRate: proportion(outcomes.filter((outcome) => outcome.changedFields.length > 0).length, outcomes.length),
    rubberStamp: proportion(stamped.length, outcomes.length),
    evidenceOpened: proportion(checked.length, outcomes.length),
    medianDecisionMs: median(outcomes.map((outcome) => outcome.decisionMs)),
    medianDecisionMsRubberStamped: median(stamped.map((outcome) => outcome.decisionMs)),
    medianDecisionMsChecked: median(checked.map((outcome) => outcome.decisionMs)),
    medianFirstEvidenceMs: median(outcomes.flatMap((outcome) => (outcome.firstEvidenceMs === null ? [] : [outcome.firstEvidenceMs]))),
    drift: {
      first,
      second,
      catch: compareProportions(first.caught, second.caught),
      evidence: compareProportions(first.evidenceOpened, second.evidenceOpened)
    },
    arms: { plain, flags, comparison: compareProportions(plain.caught, flags.caught) },
    outcomes
  };
};

/** Half-width of the 95% Wilson interval around a rate seen in `n` cases. */
export const wilsonHalfWidth = (rate: number, n: number, z = 1.96): number =>
  n <= 0 ? 1 : (z * Math.sqrt((rate * (1 - rate)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);

/** How many planted errors one operator needs before a catch rate around `rate` is known to within ± `halfWidth`. MODELLED: assumes the rate. */
export const plantedErrorsForPrecision = (rate: number, halfWidth: number, z = 1.96): number => {
  if (!(halfWidth > 0)) throw new RangeError("halfWidth must be positive");
  let n = 1;
  while (n < 100_000 && wilsonHalfWidth(rate, n, z) > halfWidth) n += 1;
  return n;
};

/** Planted errors per arm to tell true catch rates `p1` and `p2` apart (two-sided 5% level, 80% power, normal approximation). MODELLED. */
export const plantedErrorsPerArm = (p1: number, p2: number, z = 1.96, zPower = 0.8416): number => {
  if (p1 === p2) throw new RangeError("The two rates must differ");
  return Math.ceil(((z + zPower) ** 2 * (p1 * (1 - p1) + p2 * (1 - p2))) / (p1 - p2) ** 2);
};
