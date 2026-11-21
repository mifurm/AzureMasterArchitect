// @vitest-environment node

import { describe, expect, it } from "vitest";
import { sources, targets } from "../core/baseline.js";
import { ericaAvailability, ericaErrorBudget, impliedDowntimeMinutes } from "./erica-availability.js";

describe("ERICA availability steering figures", () => {
  it("carries the published target and the two 2025 misses with their source", () => {
    expect(ericaAvailability.targetPercent).toBe(targets.ericaAvailabilityPercent);
    expect(ericaAvailability.targetPercent).toBe(99.996);
    expect(ericaAvailability.misses2025.map((miss) => [miss.label, miss.availabilityPercent])).toEqual([
      ["August 2025", 99.69],
      ["October 2025", 99.29]
    ]);
    expect(ericaAvailability.monthsAtOneHundredPercent2025 + ericaAvailability.misses2025.length).toBe(12);
    expect(ericaAvailability.source).toBe(sources.accounts2025);
  });

  it("converts availability to the downtime it implies", () => {
    expect(impliedDowntimeMinutes(100, 31)).toBe(0);
    expect(impliedDowntimeMinutes(99.9, 30)).toBeCloseTo(43.2, 6);
    expect(() => impliedDowntimeMinutes(100.1, 30)).toThrow(RangeError);
    expect(() => impliedDowntimeMinutes(99, 0)).toThrow(RangeError);
  });

  it("shows how small the monthly error budget is and how far the two misses overshot it", () => {
    const budget = ericaErrorBudget();
    expect(budget.allowedMinutesPerMonth).toBeCloseTo(1.7856, 4);
    const [august, october] = budget.misses;
    expect(august.impliedDowntimeMinutes).toBeCloseTo(138.384, 3);
    expect(october.impliedDowntimeMinutes).toBeCloseTo(316.944, 3);
    expect(august.timesTheBudget).toBeCloseTo(77.5, 6);
    expect(october.timesTheBudget).toBeCloseTo(177.5, 6);
  });
});
