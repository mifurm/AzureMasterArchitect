// @vitest-environment node

import { describe, expect, it } from "vitest";
import { evaluationScenarios, scenarios } from "../data/scenarios.js";
import { evaluateScenarios } from "./evaluation.js";

describe("POC evaluation", () => {
  const report = evaluateScenarios(evaluationScenarios);

  it("evaluates every required synthetic scenario", () => {
    expect(report.summary.scenarios).toBe(evaluationScenarios.length);
    expect(report.summary.scenarios).toBeGreaterThanOrEqual(12);
    expect(report.scenarios.map((result) => result.scenarioId)).toContain(
      "prompt-injection"
    );
    expect(report.scenarios.map((result) => result.scenarioId)).toContain(
      "service-timeout"
    );
  });

  it("does not mark business targets met from synthetic fixture inputs", () => {
    expect(report.summary.averageHandlingImprovement).toBeGreaterThan(15);
    expect(report.summary.averageReportingImprovement).toBeGreaterThan(60);
    expect(report.valueHypotheses.find((item) => item.id === "VH-1")?.status).toBe(
      "unvalidated"
    );
    expect(report.dataMode).toBe("synthetic");
    expect(report.evidenceLimitations?.length).toBeGreaterThan(0);
    expect(report.valueHypotheses.filter(item => ["VH-1", "VH-3", "VH-5"].includes(item.id))
      .every(item => item.status === "unvalidated")).toBe(true);
  });

  it("separates language evidence tiers", () => {
    expect(
      report.byLanguage.find((item) => item.language === "Finnish")?.claimStatus
    ).toBe("limited evidence");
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

  it("derives gate and escalation outcomes from replay rather than fixture success flags", () => {
    const modified = evaluationScenarios.map(scenario => ({
      ...scenario, metrics: { ...scenario.metrics, dispatchGateEnforced: false, escalationCorrect: false }
    }));
    const evaluated = evaluateScenarios(modified);
    expect(evaluated.summary.humanApprovalEnforcement).toBe(100);
    expect(evaluated.scenarios.find(item => item.scenarioId === "en-hidden-emergency")?.escalationCorrect).toBe(true);
  });
});
