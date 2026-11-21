// @vitest-environment node

import { describe, expect, it } from "vitest";
import { actual2025, productivityAdjustmentKEur, targets } from "../core/baseline.js";
import { defaultAi } from "./queue-sim.js";
import {
  computeValue, defaultValueInputs, expectedWorkloadReduction, explainValue, kpiTargets, nearMissShare, productivityNeed2029Eur,
  publishedCostPerFteHourEur, publishedReadings2025, readKpi, statusOf, valueSensitivity, type ValueInputs
} from "./value-model.js";

/** The case-study illustration: 2.7M calls x 320 s x 15% = 36,000 h = 18 FTE. */
const caseStudy: ValueInputs = {
  annualNotifications: 2_700_000,
  meanServiceSeconds: 320,
  workloadReduction: 0.15,
  productiveHoursPerFte: 2_000,
  loadedRateEurPerHour: 60,
  aiRunningCostEurPerYear: 0
};

describe("expected workload reduction", () => {
  it("combines the handling reduction, the deflection of non-belonging calls and the availability", () => {
    expect(expectedWorkloadReduction({ handlingReduction: 0.15, nonBelongingDeflection: 0, aiAvailability: 1 }, 0.2)).toBeCloseTo(0.15, 12);
    expect(expectedWorkloadReduction({ handlingReduction: 0.15, nonBelongingDeflection: 0.3, aiAvailability: 1 }, 0.2)).toBeCloseTo(1 - 0.85 * 0.94, 12);
    expect(expectedWorkloadReduction({ handlingReduction: 0.15, nonBelongingDeflection: 0.3, aiAvailability: 0.5 }, 0.2)).toBeCloseTo((1 - 0.85 * 0.94) / 2, 12);
    expect(expectedWorkloadReduction({ handlingReduction: 0.1, nonBelongingDeflection: 0, aiAvailability: 0.8 }, 0.19)).toBeCloseTo(0.08, 12);
  });

  it("is nil when the AI does nothing or is never up", () => {
    expect(expectedWorkloadReduction({ handlingReduction: 0, nonBelongingDeflection: 0, aiAvailability: 1 }, 0.19)).toBe(0);
    expect(expectedWorkloadReduction({ ...defaultAi, aiAvailability: 0 }, 0.19)).toBe(0);
  });

  it("removes about a fifth of operator time with the case-study defaults", () => {
    const reduction = expectedWorkloadReduction(defaultAi, 505_000 / 2_652_550);
    expect(reduction).toBeGreaterThan(0.19);
    expect(reduction).toBeLessThan(0.2);
  });
});

describe("value in the Ministry's currency", () => {
  it("reproduces the case-study arithmetic: 36,000 hours is 18 FTE", () => {
    const value = computeValue(caseStudy);
    expect(value.hoursReleasedPerYear).toBe(36_000);
    expect(value.fteEquivalent).toBe(18);
    expect(value.grossEurPerYear).toBe(2_160_000);
    expect(value.netEurPerYear).toBe(2_160_000);
  });

  it("measures the 2029 productivity gap against the published EUR 9.281M", () => {
    expect(productivityNeed2029Eur).toBe(9_281_000);
    expect(productivityNeed2029Eur).toBe(productivityAdjustmentKEur[2029] * 1000);
    expect(computeValue(caseStudy).productivityGapShare).toBeCloseTo(2_160_000 / 9_281_000, 12);
  });

  it("converts released FTE into notifications per duty FTE from the published 5,330", () => {
    const value = computeValue(caseStudy);
    const dutyFte = 2_700_000 / actual2025.notificationsPerDutyFte;
    expect(value.dutyFteToday).toBeCloseTo(dutyFte, 10);
    expect(value.notificationsPerDutyFte).toBeCloseTo(2_700_000 / (dutyFte - 18), 8);
    expect(value.notificationsPerDutyFte).toBeCloseTo(5_526, 0);
    expect(value.notificationsPerFteUpliftPercent).toBeCloseTo(3.68, 1);
    expect(value.efficiencyGapClosedShare).toBeCloseTo((value.notificationsPerDutyFte - 5_330) / (6_100 - 5_330), 12);
    expect(value.efficiencyGapClosedShare).toBeLessThan(0.3);
  });

  it("works out the cost per notification against the EUR 25.4 cap", () => {
    const value = computeValue(caseStudy);
    expect(value.costPerNotificationEur).toBeCloseTo(27.4 - 2_160_000 / 2_700_000, 10);
    expect(value.costPerNotificationEur).toBeCloseTo(26.6, 10);
    expect(value.costGapClosedShare).toBeCloseTo(0.4, 10);
  });

  it("scales with the editable loaded rate and the FTE convention", () => {
    const dearer = computeValue({ ...caseStudy, loadedRateEurPerHour: 90 });
    expect(dearer.netEurPerYear).toBe(3_240_000);
    expect(dearer.hoursReleasedPerYear).toBe(36_000);
    expect(dearer.fteEquivalent).toBe(18);
    expect(computeValue({ ...caseStudy, productiveHoursPerFte: 1_600 }).fteEquivalent).toBe(22.5);
    expect(computeValue({ ...caseStudy, meanServiceSeconds: 400 }).hoursReleasedPerYear).toBe(45_000);
  });

  it("subtracts AI running cost from the euro value and the cost per notification, not from the hours", () => {
    const value = computeValue({ ...caseStudy, aiRunningCostEurPerYear: 500_000 });
    expect(value.hoursReleasedPerYear).toBe(36_000);
    expect(value.grossEurPerYear).toBe(2_160_000);
    expect(value.netEurPerYear).toBe(1_660_000);
    expect(value.costPerNotificationEur).toBeCloseTo(27.4 - 1_660_000 / 2_700_000, 10);
    const costlier = computeValue({ ...caseStudy, aiRunningCostEurPerYear: 5_000_000 });
    expect(costlier.netEurPerYear).toBeLessThan(0);
    expect(costlier.costPerNotificationEur).toBeGreaterThan(27.4);
  });

  it("changes nothing when no workload is removed", () => {
    const value = computeValue({ ...caseStudy, workloadReduction: 0 });
    expect(value.hoursReleasedPerYear).toBe(0);
    expect(value.fteEquivalent).toBe(0);
    expect(value.notificationsPerDutyFte).toBeCloseTo(5_330, 6);
    expect(value.costPerNotificationEur).toBeCloseTo(27.4, 10);
    expect(value.efficiencyGapClosedShare).toBeCloseTo(0, 6);
    expect(value.costGapClosedShare).toBeCloseTo(0, 10);
  });

  it("rejects impossible inputs", () => {
    expect(() => computeValue({ ...caseStudy, workloadReduction: 1 })).toThrow(RangeError);
    expect(() => computeValue({ ...caseStudy, workloadReduction: -0.1 })).toThrow(RangeError);
    expect(() => computeValue({ ...caseStudy, annualNotifications: 0 })).toThrow(RangeError);
    expect(() => computeValue({ ...caseStudy, productiveHoursPerFte: 0 })).toThrow(RangeError);
    expect(() => computeValue({ ...caseStudy, loadedRateEurPerHour: -1 })).toThrow(RangeError);
    expect(() => computeValue({ ...caseStudy, aiRunningCostEurPerYear: -1 })).toThrow(RangeError);
  });

  it("defaults to the published 2025 volume and the case-study economics", () => {
    expect(defaultValueInputs).toEqual({
      annualNotifications: 2_652_550, meanServiceSeconds: 320, productiveHoursPerFte: 2_000, loadedRateEurPerHour: 60, aiRunningCostEurPerYear: 0
    });
  });

  it("cross-checks the EUR 60/h loaded rate against published cost and FTE", () => {
    expect(publishedCostPerFteHourEur()).toBeCloseTo((27.4 * 2_652_550) / (616.3 * 2_000), 10);
    expect(publishedCostPerFteHourEur()).toBeGreaterThan(58);
    expect(publishedCostPerFteHourEur()).toBeLessThan(60);
    expect(publishedCostPerFteHourEur(1_600)).toBeGreaterThan(publishedCostPerFteHourEur());
  });
});

describe("showing the working", () => {
  it("writes each step of the case-study arithmetic as a readable line", () => {
    const lines = explainValue(computeValue(caseStudy), "case-study hypothesis");
    expect(lines).toHaveLength(7);
    expect(lines[0]).toContain("15.0%");
    expect(lines[0]).toContain("case-study hypothesis");
    expect(lines[1]).toContain("2,700,000 notifications × 320 s × 15.0% ÷ 3,600 s = 36,000 h");
    expect(lines[2]).toContain("36,000 h ÷ 2,000 productive hours = 18.0 FTE");
    expect(lines[3]).toContain("€60/h");
    expect(lines[3]).toContain("€2.16M");
    expect(lines[3]).toContain("not yet priced");
    expect(lines[4]).toContain("€9.28M");
    expect(lines[4]).toContain("23.3%");
    expect(lines[5]).toContain("5,330");
    expect(lines[5]).toContain("6,100");
    expect(lines[5]).toContain("5,526");
    expect(lines[6]).toContain("€26.60");
    expect(lines[6]).toContain("€25.40");
    expect(lines[6]).toContain("closes 40%");
  });

  it("states the AI running cost when one is entered", () => {
    const lines = explainValue(computeValue({ ...caseStudy, aiRunningCostEurPerYear: 500_000 }));
    expect(lines[3]).toContain("AI running cost");
    expect(lines[3]).toContain("€1.66M");
    expect(lines[3]).not.toContain("not yet priced");
  });
});

describe("traffic lights against the published targets", () => {
  it("states the four steering targets with their published limits", () => {
    expect(kpiTargets.meanAnswerSeconds).toMatchObject({ limit: 10, direction: "below" });
    expect(kpiTargets.within30Percent).toMatchObject({ limit: 95, direction: "above" });
    expect(kpiTargets.notificationsPerDutyFte).toMatchObject({ limit: 6_100, direction: "above" });
    expect(kpiTargets.costPerNotificationEur).toMatchObject({ limit: 25.4, direction: "below" });
    expect(kpiTargets.meanAnswerSeconds.limit).toBe(targets.meanAnswerSecondsBelow);
    for (const target of Object.values(kpiTargets)) expect(target.source.url).toContain("intermin.fi");
  });

  it("is green when the target is met, amber for a near miss and red beyond", () => {
    expect(nearMissShare).toBe(0.05);
    expect(statusOf(6, 10, "below")).toBe("green");
    expect(statusOf(10, 10, "below")).toBe("green");
    expect(statusOf(10.4, 10, "below")).toBe("amber");
    expect(statusOf(10.6, 10, "below")).toBe("red");
    expect(statusOf(98, 95, "above")).toBe("green");
    expect(statusOf(95, 95, "above")).toBe("green");
    expect(statusOf(91, 95, "above")).toBe("amber");
    expect(statusOf(89, 95, "above")).toBe("red");
  });

  it("calls it amber when the confidence interval straddles the limit", () => {
    expect(statusOf(9, 10, "below", { low: 8, high: 11 })).toBe("amber");
    expect(statusOf(5, 10, "below", { low: 4, high: 6 })).toBe("green");
    expect(statusOf(96, 95, "above", { low: 94.2, high: 97.8 })).toBe("amber");
    expect(statusOf(60, 10, "below", { low: 9, high: 111 })).toBe("amber");
    expect(statusOf(60, 10, "below", { low: 40, high: 80 })).toBe("red");
  });

  it("reads a KPI with its provenance, target and status", () => {
    const reading = readKpi("meanAnswerSeconds", 12.4, "modelled", { low: 11, high: 14 });
    expect(reading).toMatchObject({ id: "meanAnswerSeconds", value: 12.4, provenance: "modelled", status: "red" });
    expect(reading.target.limit).toBe(10);
    expect(reading.interval).toEqual({ low: 11, high: 14 });
  });

  it("shows speed green and efficiency red in the published 2025 results", () => {
    const readings = Object.fromEntries(publishedReadings2025().map((reading) => [reading.id, reading]));
    expect(readings.meanAnswerSeconds).toMatchObject({ value: 6, status: "green", provenance: "published" });
    expect(readings.within30Percent).toMatchObject({ value: 98, status: "green", provenance: "published" });
    expect(readings.notificationsPerDutyFte).toMatchObject({ value: 5_330, status: "red", provenance: "published" });
    expect(readings.costPerNotificationEur).toMatchObject({ value: 27.4, status: "red", provenance: "published" });
  });
});

describe("sensitivity to the pilot's finding", () => {
  const rows = valueSensitivity(defaultValueInputs, defaultAi, 505_000 / 2_652_550, [0.05, 0.1, 0.15, 0.2, 0.25]);

  it("rises monotonically with the handling-time reduction", () => {
    for (let index = 1; index < rows.length; index += 1) {
      expect(rows[index].workloadReduction).toBeGreaterThan(rows[index - 1].workloadReduction);
      expect(rows[index].hoursReleasedPerYear).toBeGreaterThan(rows[index - 1].hoursReleasedPerYear);
      expect(rows[index].fteEquivalent).toBeGreaterThan(rows[index - 1].fteEquivalent);
      expect(rows[index].netEurPerYear).toBeGreaterThan(rows[index - 1].netEurPerYear);
      expect(rows[index].productivityGapShare).toBeGreaterThan(rows[index - 1].productivityGapShare);
      expect(rows[index].notificationsPerDutyFte).toBeGreaterThan(rows[index - 1].notificationsPerDutyFte);
    }
  });

  it("agrees with the direct calculation at the default 15%", () => {
    const direct = computeValue({
      ...defaultValueInputs,
      workloadReduction: expectedWorkloadReduction(defaultAi, 505_000 / 2_652_550)
    });
    const row = rows.find((candidate) => candidate.handlingReduction === 0.15);
    expect(row?.fteEquivalent).toBeCloseTo(direct.fteEquivalent, 10);
    expect(row?.netEurPerYear).toBeCloseTo(direct.netEurPerYear, 4);
  });

  it("shows that a pilot finding of 5% would cover a much smaller share of the gap than 15%", () => {
    expect(rows[0].productivityGapShare).toBeLessThan(rows[2].productivityGapShare * 0.6);
  });
});
