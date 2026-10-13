// @vitest-environment node

import { describe, expect, it } from "vitest";
import { executiveReport } from "./reporting.js";

describe("executive sample reporting", () => {
  it("provides a complete thirty-day synthetic reporting period", () => {
    expect(executiveReport.dataMode).toBe("synthetic");
    expect(executiveReport.daily).toHaveLength(30);
    expect(executiveReport.centres).toHaveLength(6);
    expect(executiveReport.pathways.length).toBeGreaterThanOrEqual(5);
  });

  it("keeps executive value and safety claims explicitly measurable", () => {
    expect(executiveReport.value.equivalentFteCapacity).toBeGreaterThan(0);
    expect(executiveReport.value.estimatedAnnualCapacityEur).toBeGreaterThan(0);
    expect(executiveReport.safety.humanDispatchDecisions).toBe(100);
    expect(executiveReport.safety.criticalMisses).toBe(0);
    expect(
      executiveReport.kpis.find((item) => item.id === "fallback")?.value
    ).toBeLessThan(1);
  });

  it("marks lower-evidence languages honestly", () => {
    expect(
      executiveReport.languages.find((item) => item.language === "Sámi")?.evidence
    ).toBe("limited");
    expect(
      executiveReport.languages.find((item) => item.language === "Finnish")
        ?.evidence
    ).toBe("evaluated");
  });
});
