// @vitest-environment node
import { describe, expect, it } from "vitest";
import { wilsonInterval } from "../core/rng.js";
import { buildReviewSession, fieldIds, type FieldId, type ReviewItem } from "./canary.js";
import {
  compareProportions, judgeDecision, minimumPerComparison, plantedErrorsForPrecision, plantedErrorsPerArm, proportion,
  scoreSession, wilsonHalfWidth, type Decision
} from "./scoring.js";

const decide = (item: ReviewItem, over: Partial<Decision> = {}): Decision => ({
  itemId: item.id, accepted: true, fixedFields: [], openedEvidenceFields: [], decisionMs: 4_000, ...over
});

/** The operator looked at the evidence of the planted field and corrected it to what the caller said. */
const catches = (item: ReviewItem, over: Partial<Decision> = {}): Decision => {
  const field = item.planted!.field;
  return decide(item, {
    fixedFields: [field], openedEvidenceFields: [field], fixedValues: { [field]: item.truth[field] }, ...over
  });
};

const items = buildReviewSession({ seed: 5, calls: 12, errorRate: 0.5 });
const planted = items.filter((item) => item.planted);
const clean = items.filter((item) => !item.planted);

describe("proportions and their intervals", () => {
  it("carries a Wilson interval, and nulls instead of zeros when there is nothing to count", () => {
    expect(proportion(0, 0)).toEqual({ successes: 0, total: 0, rate: null, low: null, high: null });
    const p = proportion(2, 3);
    const w = wilsonInterval(2, 3);
    expect(p).toEqual({ successes: 2, total: 3, rate: w.value, low: w.low, high: w.high });
    expect(p.low!).toBeGreaterThan(0.2);
    expect(p.high!).toBeLessThan(0.95);
  });

  it("keeps the interval wide for a handful of cases and narrow for many", () => {
    const small = proportion(3, 3);
    const large = proportion(300, 300);
    expect(small.rate).toBe(1);
    expect(small.low!).toBeLessThan(0.45);
    expect(small.high).toBe(1);
    expect(large.low!).toBeGreaterThan(0.98);
  });

  it("clamps successes into [0, total]", () => {
    expect(proportion(9, 4).successes).toBe(4);
    expect(proportion(-1, 4).successes).toBe(0);
  });
});

describe("comparing two proportions", () => {
  it("refuses to compare when a side is empty or has fewer than the minimum cases", () => {
    expect(compareProportions(proportion(0, 0), proportion(3, 5)).verdict).toBe("no-data");
    expect(compareProportions(proportion(5, 5), proportion(0, 5)).verdict).toBe("too-small");
    expect(compareProportions(proportion(9, 9), proportion(0, 10)).verdict).toBe("too-small");
    expect(compareProportions(proportion(5, 5), proportion(0, 5), 5).verdict).toBe("clear-difference");
  });

  it("calls a difference clear only when the intervals do not overlap", () => {
    const high = compareProportions(proportion(10, 10), proportion(0, 10));
    expect(high).toEqual({ verdict: "clear-difference", higher: "a", minimum: minimumPerComparison });
    expect(compareProportions(proportion(0, 10), proportion(10, 10)).higher).toBe("b");
    expect(compareProportions(proportion(6, 10), proportion(5, 10))).toEqual({ verdict: "no-clear-difference", higher: null, minimum: minimumPerComparison });
  });
});

describe("one decision", () => {
  it("is a rubber stamp only when filed unchanged without opening any evidence", () => {
    const item = clean[0];
    expect(judgeDecision(item, decide(item)).rubberStamp).toBe(true);
    expect(judgeDecision(item, decide(item, { openedEvidenceFields: ["phone"] })).rubberStamp).toBe(false);
    expect(judgeDecision(item, decide(item, { fixedFields: ["phone"], fixedValues: { phone: "0401112222" } })).rubberStamp).toBe(false);
  });

  it("calls a corrected planted error caught, an untouched one missed and a wrong correction misfixed", () => {
    const item = planted[0];
    const field = item.planted!.field;
    expect(judgeDecision(item, catches(item)).verdict).toBe("caught");
    expect(judgeDecision(item, decide(item)).verdict).toBe("missed");
    expect(judgeDecision(item, decide(item, { fixedFields: [field], fixedValues: { [field]: item.planted!.aiValue + "9" } })).verdict).toBe("misfixed");
  });

  it("assumes a fix without a value is right on a planted field and wrong on a correct one", () => {
    const item = planted[0];
    expect(judgeDecision(item, decide(item, { fixedFields: [item.planted!.field] })).verdict).toBe("caught");
    const other = fieldIds.find((field) => field !== item.planted!.field)!;
    expect(judgeDecision(item, decide(item, { fixedFields: [other] })).falseCorrections).toEqual([other]);
  });

  it("does not count a cosmetic change to a correct field as a false correction", () => {
    const item = clean[0];
    const outcome = judgeDecision(item, decide(item, { fixedFields: ["phone"], fixedValues: { phone: item.truth.phone.replace(/ /g, "") } }));
    expect(outcome.verdict).toBe("clean");
    expect(outcome.falseCorrections).toEqual([]);
    expect(outcome.changedFields).toEqual(["phone"]);
  });

  it("calls changing a correct field to something else a false correction", () => {
    const item = clean[0];
    const outcome = judgeDecision(item, decide(item, { fixedFields: ["age"], fixedValues: { age: String(Number(item.truth.age) + 1) } }));
    expect(outcome.verdict).toBe("false-correction");
    expect(outcome.falseCorrections).toEqual(["age"]);
  });

  it("records whether the planted field carried a doubt flag", () => {
    const flagged = buildReviewSession({ seed: 8, calls: 16, errorRate: 0.5, flagRecall: 1, falseFlag: 0 });
    for (const item of flagged.filter((entry) => entry.planted)) {
      expect(judgeDecision(item, decide(item)).plantedFlagged).toBe(item.display === "doubt-flags");
    }
    for (const item of flagged.filter((entry) => !entry.planted)) expect(judgeDecision(item, decide(item)).plantedFlagged).toBeNull();
  });
});

describe("scoring a session", () => {
  it("has nothing to report for zero decisions", () => {
    const score = scoreSession(items, []);
    expect(score.filed).toBe(0);
    expect(score.planted).toBe(0);
    for (const metric of [score.caught, score.missed, score.falseCorrections, score.overrideRate, score.rubberStamp, score.evidenceOpened]) {
      expect(metric).toEqual({ successes: 0, total: 0, rate: null, low: null, high: null });
    }
    expect(score.medianDecisionMs).toBeNull();
    expect(score.medianDecisionMsRubberStamped).toBeNull();
    expect(score.medianDecisionMsChecked).toBeNull();
    expect(score.medianFirstEvidenceMs).toBeNull();
    expect(score.drift.catch.verdict).toBe("no-data");
    expect(score.arms.comparison.verdict).toBe("no-data");
    expect(score.outcomes).toEqual([]);
  });

  it("reports no catch rate yet while only clean records have been decided", () => {
    const score = scoreSession(items, clean.slice(0, 3).map((item) => decide(item)));
    expect(score.filed).toBe(3);
    expect(score.planted).toBe(0);
    expect(score.caught.rate).toBeNull();
    expect(score.missed.rate).toBeNull();
    expect(score.rubberStamp).toMatchObject({ successes: 3, total: 3, rate: 1 });
    expect(score.falseCorrections).toMatchObject({ successes: 0, total: 12 });
  });

  it("scores accepting everything as a miss on every planted error and a rubber stamp on every record", () => {
    const score = scoreSession(items, items.map((item) => decide(item)));
    expect(score.filed).toBe(items.length);
    expect(score.planted).toBe(planted.length);
    expect(score.clean).toBe(clean.length);
    expect(score.caught).toMatchObject({ successes: 0, total: planted.length, rate: 0 });
    expect(score.missed).toMatchObject({ successes: planted.length, total: planted.length, rate: 1 });
    expect(score.caught.low).toBe(0);
    expect(score.caught.high!).toBeGreaterThan(0.2);
    expect(score.rubberStamp).toMatchObject({ successes: items.length, total: items.length, rate: 1 });
    expect(score.evidenceOpened.rate).toBe(0);
    expect(score.overrideRate.rate).toBe(0);
    expect(score.falseCorrections.successes).toBe(0);
    expect(score.falseCorrections.total).toBe(clean.length * 4 + planted.length * 3);
  });

  it("scores fixing every planted error as a perfect catch rate that still has an interval below 1", () => {
    const decisions = items.map((item) => (item.planted ? catches(item) : decide(item, { openedEvidenceFields: ["phone"] })));
    const score = scoreSession(items, decisions);
    expect(score.caught).toMatchObject({ successes: planted.length, total: planted.length, rate: 1, high: 1 });
    expect(score.caught.low!).toBeLessThan(1);
    expect(score.missed.rate).toBe(0);
    expect(score.misfixed).toBe(0);
    expect(score.rubberStamp.rate).toBe(0);
    expect(score.evidenceOpened.rate).toBe(1);
    expect(score.overrideRate).toMatchObject({ successes: planted.length, total: items.length });
  });

  it("keeps a planted field changed to something wrong out of both the caught and the missed counts", () => {
    const field = planted[0].planted!.field;
    const decisions = items.map((item) => (item === planted[0]
      ? decide(item, { fixedFields: [field], fixedValues: { [field]: "wrong" } })
      : decide(item)));
    const score = scoreSession(items, decisions);
    expect(score.misfixed).toBe(1);
    expect(score.caught.successes).toBe(0);
    expect(score.missed.successes).toBe(planted.length - 1);
    expect(score.caught.total).toBe(planted.length);
  });

  it("counts false corrections over every correct field the operator reviewed", () => {
    const item = clean[0];
    const score = scoreSession(items, [
      decide(item, { fixedFields: ["address", "age"], fixedValues: { address: "Nowhere 1, Oulu", age: "1" } }),
      decide(clean[1])
    ]);
    expect(score.falseCorrections).toMatchObject({ successes: 2, total: 8 });
    expect(score.overrideRate).toMatchObject({ successes: 1, total: 2 });
  });

  it("ignores skipped records, repeated decisions and records that are not in the session", () => {
    const score = scoreSession(items, [
      decide(clean[0]),
      decide(clean[0], { openedEvidenceFields: ["phone"] }),
      { ...decide(clean[1]), accepted: false },
      decide({ ...clean[2], id: "item-99" })
    ]);
    expect(score.filed).toBe(1);
    expect(score.skipped).toBe(1);
    expect(score.rubberStamp.successes).toBe(1);
  });

  it("takes the records in session order whatever order the decisions arrive in", () => {
    const score = scoreSession(items, [...items].reverse().map((item) => decide(item)));
    expect(score.outcomes.map((outcome) => outcome.number)).toEqual(items.map((item) => item.number));
  });
});

describe("times", () => {
  it("takes the median decision time, overall and for stamped and checked records separately", () => {
    const score = scoreSession(items, [
      decide(clean[0], { decisionMs: 2_000 }),
      decide(clean[1], { decisionMs: 4_000 }),
      decide(clean[2], { decisionMs: 30_000, openedEvidenceFields: ["phone"], firstEvidenceMs: 6_000 }),
      decide(clean[3], { decisionMs: 40_000, openedEvidenceFields: ["age"], firstEvidenceMs: 10_000 })
    ]);
    expect(score.medianDecisionMs).toBe(17_000);
    expect(score.medianDecisionMsRubberStamped).toBe(3_000);
    expect(score.medianDecisionMsChecked).toBe(35_000);
    expect(score.medianFirstEvidenceMs).toBe(8_000);
  });

  it("has a median of the single value for one record", () => {
    expect(scoreSession(items, [decide(clean[0], { decisionMs: 5_000 })]).medianDecisionMs).toBe(5_000);
  });
});

describe("complacency drift between the halves", () => {
  const long = buildReviewSession({ seed: 21, calls: 40, errorRate: 0.5 });
  const half = long.length / 2;

  it("says a small session is too small to compare the halves", () => {
    const score = scoreSession(items, items.map((item, index) => (item.planted && index < items.length / 2 ? catches(item) : decide(item))));
    expect(score.drift.first.caught.rate).toBe(1);
    expect(score.drift.second.caught.rate).toBe(0);
    expect(score.drift.first.planted + score.drift.second.planted).toBe(planted.length);
    expect(score.drift.catch.verdict).toBe("too-small");
    expect(score.drift.first.caught.low).not.toBeNull();
  });

  it("calls a drift clear only with enough planted errors per half and non-overlapping intervals", () => {
    const decisions = long.map((item, index) => (item.planted && index < half ? catches(item) : decide(item)));
    const score = scoreSession(long, decisions);
    expect(score.drift.first.planted).toBe(10);
    expect(score.drift.second.planted).toBe(10);
    expect(score.drift.catch).toEqual({ verdict: "clear-difference", higher: "a", minimum: 10 });
  });

  it("does not call a small difference clear even with enough cases", () => {
    let caughtFirst = 0;
    let caughtSecond = 0;
    const decisions = long.map((item, index) => {
      if (!item.planted) return decide(item);
      if (index < half) return caughtFirst++ < 6 ? catches(item) : decide(item);
      return caughtSecond++ < 5 ? catches(item) : decide(item);
    });
    expect(scoreSession(long, decisions).drift.catch.verdict).toBe("no-clear-difference");
  });

  it("also tracks how often evidence was opened in each half", () => {
    const decisions = long.map((item, index) => decide(item, { openedEvidenceFields: index < half ? ["phone"] : [] }));
    const score = scoreSession(long, decisions);
    expect(score.drift.first.evidenceOpened.rate).toBe(1);
    expect(score.drift.second.evidenceOpened.rate).toBe(0);
    expect(score.drift.evidence.verdict).toBe("clear-difference");
  });

  it("splits an odd number of records with the extra one in the first half", () => {
    const odd = items.slice(0, 7);
    const score = scoreSession(odd, odd.map((item) => decide(item)));
    expect(score.drift.first.items).toBe(4);
    expect(score.drift.second.items).toBe(3);
  });
});

describe("doubt flags against plain", () => {
  it("scores each arm on its own planted errors", () => {
    const set = buildReviewSession({ seed: 33, calls: 40, errorRate: 0.5, flagRecall: 1, falseFlag: 0 });
    const decisions = set.map((item) => (item.planted && item.flags[item.planted.field] ? catches(item) : decide(item)));
    const score = scoreSession(set, decisions);
    expect(score.arms.flags.planted + score.arms.plain.planted).toBe(20);
    expect(score.arms.flags.caught.rate).toBe(1);
    expect(score.arms.plain.caught.rate).toBe(0);
    expect(score.arms.plain.caught.low).toBe(0);
    expect(score.arms.comparison).toEqual({ verdict: "clear-difference", higher: "b", minimum: 10 });
  });

  it("says the arms are too small to compare in an ordinary session", () => {
    const score = scoreSession(items, items.map((item) => (item.planted ? catches(item) : decide(item))));
    expect(score.arms.flags.planted + score.arms.plain.planted).toBe(planted.length);
    expect(score.arms.comparison.verdict).toBe("too-small");
  });
});

describe("how many planted errors the pilot needs", () => {
  it("shrinks the Wilson half-width as cases are added", () => {
    expect(wilsonHalfWidth(0.8, 0)).toBe(1);
    expect(wilsonHalfWidth(0.8, 10)).toBeGreaterThan(wilsonHalfWidth(0.8, 100));
    expect(wilsonHalfWidth(0.8, 100)).toBeGreaterThan(wilsonHalfWidth(0.8, 1000));
  });

  it("finds the smallest number of planted errors that reaches a half-width", () => {
    const n = plantedErrorsForPrecision(0.8, 0.1);
    expect(wilsonHalfWidth(0.8, n)).toBeLessThanOrEqual(0.1);
    expect(wilsonHalfWidth(0.8, n - 1)).toBeGreaterThan(0.1);
    expect(n).toBeGreaterThan(40);
    expect(() => plantedErrorsForPrecision(0.8, 0)).toThrow(RangeError);
  });

  it("sizes an arm comparison with the textbook two-proportion formula", () => {
    expect(plantedErrorsPerArm(0.7, 0.9)).toBe(59);
    expect(plantedErrorsPerArm(0.9, 0.7)).toBe(59);
    expect(plantedErrorsPerArm(0.5, 0.6)).toBeGreaterThan(plantedErrorsPerArm(0.5, 0.8));
    expect(() => plantedErrorsPerArm(0.5, 0.5)).toThrow(RangeError);
  });

  it("names every field the same way the canary does", () => {
    const fields: FieldId[] = [...fieldIds];
    expect(fields).toEqual(["incident", "address", "phone", "age"]);
  });
});
