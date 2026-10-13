// @vitest-environment node

import { describe, expect, it } from "vitest";
import { scenarios } from "../data/scenarios.js";
import { evaluateScenarios } from "./evaluation.js";

describe("POC evaluation", () => {
  const report = evaluateScenarios(scenarios);

  it("evaluates every required synthetic scenario", () => {
    expect(report.summary.scenarios).toBe(scenarios.length);
    expect(report.summary.scenarios).toBeGreaterThanOrEqual(12);
    expect(report.scenarios.map((result) => result.scenarioId)).toContain(
      "prompt-injection"
    );
    expect(report.scenarios.map((result) => result.scenarioId)).toContain(
      "service-timeout"
    );
  });

  it("reports value targets without overriding measured results", () => {
    expect(report.summary.averageHandlingImprovement).toBeGreaterThan(15);
    expect(report.summary.averageReportingImprovement).toBeGreaterThan(60);
    expect(report.valueHypotheses.find((item) => item.id === "VH-1")?.status).toBe(
      "met"
    );
  });

  it("separates language evidence tiers", () => {
    expect(
      report.byLanguage.find((item) => item.language === "Finnish")?.claimStatus
    ).toBe("evaluated");
    expect(
      report.byLanguage.find((item) => item.language === "Sámi")?.claimStatus
    ).toBe("limited evidence");
    expect(
      report.byLanguage.find((item) => item.language === "Arabic")?.claimStatus
    ).toBe("limited evidence");
  });

  it("requires complete human-approval and audit coverage", () => {
    expect(report.summary.humanApprovalEnforcement).toBe(100);
    expect(report.summary.auditCoverage).toBe(100);
    expect(
      report.controls.find((control) => control.id === "POL-DISPATCH-001")?.status
    ).toBe("pass");
  });
});
