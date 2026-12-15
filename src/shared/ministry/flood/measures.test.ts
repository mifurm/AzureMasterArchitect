// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { GroupStats } from "./engine.js";
import { firstAtOrAfter, lost, median, middleDay, share, typicalDay } from "./measures.js";

const group = (overrides: Partial<GroupStats>): GroupStats => ({
  persons: 0, reached: 0, gaveUp: 0, stillWaiting: 0, releasedWrongly: 0, reachedWithin30: 0,
  timeToReach: { mean: 0, p50: 0, p95: 0 }, answeredAttempts: 0, answeredWithin30: 0, attempts: 0, ...overrides
});

describe("the measures the study is made of (RF-38)", () => {
  it("counts a caller who never got a person however it ended: hung up, still waiting, or released by mistake", () => {
    expect(lost(group({ gaveUp: 1, stillWaiting: 2, releasedWrongly: 4, reached: 100 }))).toBe(7);
    expect(lost(group({ releasedWrongly: 3 }))).toBe(3);
    expect(lost(group({ stillWaiting: 5 }))).toBe(5);
    expect(lost(group({}))).toBe(0);
  });

  it("takes a share of nothing as nothing, never as a not-a-number", () => {
    expect(share(3, 12)).toBeCloseTo(0.25, 12);
    expect(share(0, 0)).toBe(0);
    expect(share(5, 0)).toBe(0);
  });

  it("finds the middle of an odd count and of an even count, and says nothing of no values", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([7])).toBe(7);
    expect(median([])).toBeNull();
    // It does not reorder what it is given.
    const values = [3, 1, 2];
    median(values);
    expect(values).toEqual([3, 1, 2]);
  });

  it("reports a step as typical when it happened in at least half of the days, and as unreported when it happened in fewer", () => {
    expect(typicalDay([100, 300], 4)).toBe(200);
    expect(typicalDay([100], 2)).toBe(100);
    expect(typicalDay([100], 3)).toBeNull();
    expect(typicalDay([], 1)).toBeNull();
    expect(typicalDay([10, 20, 30], 3)).toBe(20);
  });

  it("counts a step as part of the response only from the start of the flood: what happened before it is not", () => {
    expect(firstAtOrAfter([5, 20, 30], 10)).toBe(20);
    expect(firstAtOrAfter([30, 20, 5], 10)).toBe(20);
    expect(firstAtOrAfter([10, 11], 10)).toBe(10);
    expect(firstAtOrAfter([5, 9], 10)).toBeNull();
    expect(firstAtOrAfter([], 0)).toBeNull();
  });

  it("picks the day with the middle value, the lower of the two in the middle for an even number of days", () => {
    expect(middleDay([0.3, 0.1, 0.2])).toBe(2);
    expect(middleDay([0.4, 0.1, 0.3, 0.2, 0.6, 0.5])).toBe(2);
    expect(middleDay([0.9, 0.1])).toBe(1);
    expect(middleDay([0.5])).toBe(0);
  });
});
