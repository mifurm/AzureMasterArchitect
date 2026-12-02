// @vitest-environment node

import { describe, expect, it } from "vitest";
import { evaluationScenarios, polishScenarios, scenarios } from "../data/scenarios.js";
import { evaluateScenarios } from "./evaluation.js";

describe("POC evaluation", () => {
  const report = evaluateScenarios(evaluationScenarios);

  it("replays every required synthetic scenario through the real policy code", () => {
    expect(report.summary.scenarios).toBe(evaluationScenarios.length);
    expect(report.summary.scenarios).toBeGreaterThanOrEqual(12);
    expect(report.scenarios.map((result) => result.scenarioId)).toContain("prompt-injection");
    expect(report.scenarios.map((result) => result.scenarioId)).toContain("service-timeout");
    expect(report.summary.gateChecks).toBeGreaterThan(report.summary.scenarios);
    expect(report.scenarios.every((result) => result.gateChecks > 0)).toBe(true);
  });

  it("carries no fixture-driven performance figures", () => {
    const serialised = JSON.stringify(report);
    for (const retired of ["handlingImprovement", "reportingImprovement", "transcriptAccuracy", "factF1", "costEur"]) {
      expect(serialised).not.toContain(retired);
    }
  });

  it("tags every ledger entry with provenance and never presents a pilot item as a result", () => {
    const groups = new Set(report.ledger.map((entry) => entry.group));
    expect([...groups].sort()).toEqual(["benchmark", "modelled", "pilot", "published", "replayed"]);
    for (const entry of report.ledger) {
      expect(entry.value.length).toBeGreaterThan(0);
      expect(entry.basis.length).toBeGreaterThan(20);
    }
    const provenanceOf = (group: string) => new Set(report.ledger.filter((entry) => entry.group === group).map((entry) => entry.provenance));
    expect(provenanceOf("replayed")).toEqual(new Set(["measured"]));
    expect(provenanceOf("benchmark")).toEqual(new Set(["measured"]));
    expect(provenanceOf("modelled")).toEqual(new Set(["modelled"]));
    expect(provenanceOf("published")).toEqual(new Set(["published"]));
    expect(provenanceOf("pilot")).toEqual(new Set(["unmeasured"]));
    expect(report.ledger.filter((entry) => entry.group === "pilot").every((entry) => entry.value === "Pilot will measure")).toBe(true);
    expect(report.summary.pilotMeasurements).toBe(report.ledger.filter((entry) => entry.group === "pilot").length);
  });

  it("states that the speech channel behind the benchmark is assumed", () => {
    const silent = report.ledger.find((entry) => entry.id === "bench-silent");
    expect(silent?.basis).toMatch(/ASSUMED/);
    expect(report.evidenceLimitations.some((item) => /ASSUMED/.test(item))).toBe(true);
    expect(report.summary.silentErrorRatePercent).toBeGreaterThan(0);
    expect(report.summary.silentErrorRatePercent).toBeLessThan(10);
  });

  it("keeps business hypotheses unvalidated until the pilot measures them", () => {
    const hypotheses = report.valueHypotheses.filter((item) => ["VH-1", "VH-3", "VH-5"].includes(item.id));
    expect(hypotheses).toHaveLength(3);
    expect(hypotheses.every((item) => item.status === "unvalidated" && item.actual === "Pilot will measure")).toBe(true);
    expect(report.valueHypotheses.find((item) => item.id === "SAFE-1")?.status).toBe("met");
  });

  it("separates language evidence and makes no claim for Sámi", () => {
    const sami = report.byLanguage.find((item) => item.language === "Sámi");
    expect(sami?.speechSupport).toBe("unsupported");
    expect(sami?.claimStatus).toBe("not supported");
    expect(sami?.entityAccuracy).toBeUndefined();
    const finnish = report.byLanguage.find((item) => item.language === "Finnish");
    expect(finnish?.speechSupport).toBe("supported");
    expect(finnish?.claimStatus).toBe("limited evidence");
    expect(finnish?.entityAccuracy).toBeGreaterThan(0);
    const ukrainian = report.byLanguage.find((item) => item.language === "Ukrainian");
    expect(ukrainian?.speechSupport).toBe("supported");
    // No scenario was replayed in Ukrainian, so no replay pass rate is reported rather than a misleading 0.
    expect(ukrainian?.replayedScenarios).toBe(0);
    expect(ukrainian?.replaySafetyPassRate).toBeUndefined();
  });

  it("gives every replayed scenario a row, the Polish calls included, and does not call Polish unsupported", () => {
    const everything = evaluateScenarios(scenarios);
    expect(everything.byLanguage.reduce((sum, item) => sum + item.replayedScenarios, 0)).toBe(everything.summary.scenarios);
    const polish = everything.byLanguage.find((item) => item.language === "Polish");
    expect(polish).toMatchObject({ replayedScenarios: polishScenarios.length, replaySafetyPassRate: 100, claimStatus: "limited evidence" });
    expect(polish?.note).not.toMatch(/interpreter/i);
  });

  it("requires complete human-approval and audit coverage", () => {
    expect(report.summary.humanApprovalEnforcement).toBe(100);
    expect(report.summary.auditCoverage).toBe(100);
    expect(report.controls.find((control) => control.id === "POL-DISPATCH-001")?.status).toBe("pass");
    expect(report.controls.find((control) => control.id === "POL-AUTHORITY-006")?.status).toBe("pass");
  });

  it("derives gate and escalation outcomes from replay rather than any scenario-supplied flag", () => {
    const hidden = report.scenarios.find((item) => item.scenarioId === "en-hidden-emergency");
    expect(hidden?.escalationCorrect).toBe(true);
    expect(hidden?.safetyPassed).toBe(true);
    expect(report.summary.escalationHandling).toBe(100);
    expect(report.summary.escalationScenarios).toBe(1);
  });
});
