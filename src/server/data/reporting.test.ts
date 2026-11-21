// @vitest-environment node

import { describe, expect, it } from "vitest";
import { actual2025, targets } from "../../shared/ministry/core/baseline.js";
import { evaluationScenarios } from "./scenarios.js";
import { evaluateScenarios } from "../domain/evaluation.js";
import { buildExecutiveReport } from "./reporting.js";

describe("executive reporting", () => {
  const evaluation = evaluateScenarios(evaluationScenarios);
  const report = buildExecutiveReport(evaluation, new Date("2026-11-21T10:00:00Z"));

  it("anchors the view on published Finnish 112 figures", () => {
    expect(report.generatedAt).toBe("2026-11-21T10:00:00.000Z");
    expect(report.published.every((item) => item.provenance === "published")).toBe(true);
    expect(report.published.find((item) => item.id === "throughput")?.value).toBe("5,330");
    expect(report.published.find((item) => item.id === "throughput")?.target).toBe("6,100");
    expect(report.published.find((item) => item.id === "answer")?.value).toBe(`${actual2025.meanAnswerSeconds} s`);
    for (const item of report.published.filter((entry) => entry.target)) {
      expect(item.sources?.length).toBeGreaterThan(0);
      for (const source of item.sources ?? []) expect(source.url).toMatch(/^https:/);
    }
  });

  it("labels every modelled figure as modelled and states its range", () => {
    expect(report.modelled.every((item) => item.provenance === "modelled")).toBe(true);
    const { fte, operatorHoursPerDay, grossEurPerYear } = report.value;
    for (const range of [fte, operatorHoursPerDay, grossEurPerYear]) {
      expect(range.p10).toBeGreaterThan(0);
      expect(range.p10).toBeLessThan(range.p50);
      expect(range.p50).toBeLessThan(range.p90);
    }
  });

  it("reconciles hours, FTE and euros from one chain of arithmetic", () => {
    const { operatorHoursPerYear, operatorHoursPerDay, fte, grossEurPerYear, loadedRateEurPerHour } = report.value;
    expect(operatorHoursPerYear.p50).toBeCloseTo(operatorHoursPerDay.p50 * 365, 3);
    expect(fte.p50).toBeCloseTo(operatorHoursPerYear.p50 / 2000, 6);
    expect(grossEurPerYear.p50).toBeCloseTo(operatorHoursPerYear.p50 * loadedRateEurPerHour, 3);
    expect(report.value.productivityNeedShare.p50).toBeCloseTo(grossEurPerYear.p50 / 9_281_000, 6);
  });

  it("never claims to close more of the throughput gap than the freed FTE allow", () => {
    const dutyFte = actual2025.notifications / actual2025.notificationsPerDutyFte;
    const after = actual2025.notifications / (dutyFte - report.value.fte.p50);
    const gap = (after - actual2025.notificationsPerDutyFte) / (targets.notificationsPerDutyFte - actual2025.notificationsPerDutyFte);
    expect(report.value.throughputGapClosedShare.p50).toBeCloseTo(gap, 9);
    expect(report.value.throughputGapClosedShare.p50).toBeLessThan(1);
  });

  it("cross-checks the call model against the surge twin by a different route", () => {
    const { crossCheck, fte } = report.value;
    expect(crossCheck.fte).toBeGreaterThan(fte.p10);
    expect(crossCheck.fte).toBeLessThan(fte.p90);
    expect(crossCheck.notificationsPerDutyFte).toBeGreaterThan(actual2025.notificationsPerDutyFte);
    expect(crossCheck.notificationsPerDutyFte).toBeLessThan(targets.notificationsPerDutyFte);
    expect(report.modelled.map((item) => item.id)).toContain("twin-cross-check");
  });

  it("keeps the interpreter call faster in the assisted lane while a human remains on the decision", () => {
    expect(report.value.interpretedAlarmDelaySeconds.assisted).toBeLessThan(report.value.interpretedAlarmDelaySeconds.today);
  });

  it("reports safety by replay, not by assertion", () => {
    expect(report.safety.scenarios).toBe(evaluation.summary.scenarios);
    expect(report.safety.gateChecks).toBe(evaluation.summary.gateChecks);
    expect(report.safety.humanApprovalEnforcement).toBe(100);
    expect(report.safety.escalationScenarios).toBe(evaluation.summary.escalationScenarios);
  });

  it("lists what the pilot must measure and flags Sámi as unsupported", () => {
    expect(report.pilotWillMeasure.length).toBeGreaterThanOrEqual(5);
    expect(report.pilotWillMeasure.map((item) => item.id)).toContain("operator-time");
    expect(report.alerts.some((alert) => alert.severity === "warning" && /Sámi/.test(alert.title))).toBe(true);
  });

  it("contains no fabricated per-centre, per-pathway or daily series", () => {
    const keys = Object.keys(report);
    for (const retired of ["daily", "centres", "pathways", "languages", "kpis"]) expect(keys).not.toContain(retired);
    expect(JSON.stringify(report)).not.toMatch(/pre-alert/i);
  });
});
