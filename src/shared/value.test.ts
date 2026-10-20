import { describe, expect, it } from "vitest";
import { estimateAnnualCapacity } from "./value";

describe("explicit synthetic capacity assumptions", () => {
  it("reconciles 15 percent handling savings without double-counting reporting", () => {
    expect(estimateAnnualCapacity(15)).toEqual({ hours: 36_000, fte: 18, eur: 2_160_000 });
    expect(estimateAnnualCapacity(0)).toEqual({ hours: 0, fte: 0, eur: 0 });
  });
  it.each([NaN, Infinity, -1, 101])("rejects invalid handling percentages: %s", value => {
    expect(() => estimateAnnualCapacity(value)).toThrow(RangeError);
  });
});
