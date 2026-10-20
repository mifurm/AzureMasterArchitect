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

  it("keeps illustrative value and safety figures in the explicitly synthetic report", () => {
    expect(executiveReport.value.equivalentFteCapacity).toBeGreaterThan(0);
    expect(executiveReport.value.estimatedAnnualCapacityEur).toBeGreaterThan(0);
    expect(executiveReport.safety.humanDispatchDecisions).toBe(100);
    expect(executiveReport.safety.criticalMisses).toBe(0);
    expect(
      executiveReport.kpis.find((item) => item.id === "fallback")?.value
    ).toBeLessThan(1);
  });

  it("does not mark any language operationally evaluated from fixtures", () => {
    expect(
      executiveReport.languages.find((item) => item.language === "Sámi")?.evidence
    ).toBe("limited");
    expect(
      executiveReport.languages.find((item) => item.language === "Finnish")
        ?.evidence
    ).toBe("limited");
    expect(executiveReport.languages.every(language => language.evidence === "limited")).toBe(true);
  });

  it("reconciles annual FTE and money against call-weighted handling savings without adding reporting", () => {
    const calls = executiveReport.daily.reduce((sum, day) => sum + day.calls, 0);
    const savedHours = executiveReport.daily.reduce((sum, day) =>
      sum + day.calls * (day.baselineHandlingSeconds - day.averageHandlingSeconds) / 3600, 0);
    const annualHours = savedHours / calls * 2_700_000;
    expect(executiveReport.value.operatorHoursReleased).toBe(Math.round(savedHours));
    expect(executiveReport.value.equivalentFteCapacity).toBe(Math.round(annualHours / 2000 * 10) / 10);
    expect(executiveReport.value.estimatedAnnualCapacityEur).toBe(Math.round(annualHours * 60));
  });
});
