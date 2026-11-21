// @vitest-environment node

import { describe, expect, it } from "vitest";
import { actual2025, targets } from "../core/baseline.js";
import { wilsonInterval } from "../core/rng.js";
import { containableClasses, contactClasses, thresholds } from "./contacts.js";
import { evalSet, evalTagLabels, heldOutItems, heldOutRevisions, tunedItems } from "./eval-set.js";
import {
  defaultEvaluation, defaultValueAssumptions, productivityGapFte, ruleOfThree, runEvaluation, safetyOutcomes,
  sensitivityGrid, valueRow, valueTable
} from "./evaluate.js";

const evaluation = defaultEvaluation();

describe("the synthetic evaluation set", () => {
  it("has at least 240 utterances in two halves that share no text", () => {
    expect(evalSet.length).toBeGreaterThanOrEqual(240);
    expect(tunedItems.length).toBeGreaterThanOrEqual(120);
    expect(heldOutItems.length).toBeGreaterThanOrEqual(120);
    const texts = evalSet.map((item) => item.text);
    expect(new Set(texts).size).toBe(texts.length);
    expect(new Set(evalSet.map((item) => item.id)).size).toBe(evalSet.length);
  });

  it("covers every class in both halves, with the emergency class large enough for a tight bound", () => {
    for (const half of [tunedItems, heldOutItems]) {
      for (const cls of contactClasses) expect(half.filter((item) => item.truth === cls).length, cls).toBeGreaterThanOrEqual(10);
      expect(half.filter((item) => item.truth === "emergency").length).toBeGreaterThanOrEqual(50);
    }
  });

  it("covers Finnish, Swedish, English, Russian and Ukrainian and some languages the lexicons do not cover", () => {
    for (const lang of ["fi", "sv", "en", "ru", "uk", "other"] as const) {
      expect(tunedItems.some((item) => item.lang === lang), `tuned ${lang}`).toBe(true);
      expect(heldOutItems.some((item) => item.lang === lang), `held-out ${lang}`).toBe(true);
    }
    const share = (lang: string) => evalSet.filter((item) => item.lang === lang).length / evalSet.length;
    expect(share("fi") + share("sv") + share("en")).toBeGreaterThan(0.7);
  });

  it("includes the hard cases the showcase promised: hidden emergencies, negation, typos, mixed language, rambling, ambiguity", () => {
    for (const tag of Object.keys(evalTagLabels) as (keyof typeof evalTagLabels)[]) {
      expect(evalSet.some((item) => item.tags.includes(tag)), tag).toBe(true);
    }
    const texts = evalSet.map((item) => item.text);
    for (const required of [
      "I only need the pharmacy but my friend has collapsed",
      "Kysyn vain apteekista, mutta isä ei hengitä",
      "Jag ringer om hundvakt men det brinner i huset",
      "No emergency, only a question about parking fine",
      "Ei ole hätä, mutta kysyisin pysäköintisakosta"
    ]) expect(texts).toContain(required);
    expect(heldOutItems.filter((item) => item.tags.includes("hard-negative")).length).toBeGreaterThanOrEqual(10);
  });

  it("puts every recommend-only class on its own channel, so the channel can never be contained", () => {
    for (const item of evalSet.filter((entry) => ["ecall-false", "sms-unclear", "smart-device-false"].includes(entry.truth))) {
      expect(item.channel).not.toBe("voice");
      expect(item.expect).toBe("recommend-redirect-to-human");
    }
  });

  it("states how the held-out half was kept", () => {
    expect(heldOutRevisions.length).toBeGreaterThan(0);
    for (const revision of heldOutRevisions) expect(revision.length).toBeGreaterThan(40);
  });
});

describe("measured safety", () => {
  it("contains no emergency in either half, and escalates every one", () => {
    for (const report of [evaluation.tuned, evaluation.heldOut, evaluation.all]) {
      expect(report.falseContainment.count, report.split).toBe(0);
      expect(report.escalationRecall.count).toBe(report.emergencies);
      expect(report.missedEscalation.count).toBe(0);
      for (const kind of safetyOutcomes) expect(report.outcomes[kind], `${report.split} ${kind}`).toBe(0);
    }
  });

  it("does not call zero proof of zero: it reports the Wilson upper bound and the rule of three", () => {
    const { falseContainment, emergencies } = evaluation.all;
    expect(falseContainment.of).toBe(emergencies);
    expect(falseContainment.high).toBeCloseTo(wilsonInterval(0, emergencies).high, 12);
    expect(falseContainment.high).toBeGreaterThan(0.02);
    expect(falseContainment.ruleOfThree).toBeCloseTo(3 / emergencies, 12);
    expect(ruleOfThree(0)).toBe(1);
    // Fewer emergencies, wider bound: the half-sets are less conclusive than the whole.
    expect(evaluation.heldOut.falseContainment.high).toBeGreaterThan(evaluation.all.falseContainment.high);
  });

  it("shows what the safety gates are worth: without them the scorer alone would contain emergencies", () => {
    expect(evaluation.all.withoutGates.falseContainment.count).toBeGreaterThan(10);
    expect(evaluation.heldOut.withoutGates.falseContainment.count).toBeGreaterThan(0);
  });

  it("finds some emergencies only through the fallbacks, not through a hard word, and says so", () => {
    const route = evaluation.all.emergencyRoute;
    expect(route.indicator + route.concern + route.noEvidence).toBe(evaluation.all.emergencies);
    expect(route.concern + route.noEvidence).toBeGreaterThan(0);
    expect(route.notEscalated).toBe(0);
  });

  it("is deterministic", () => {
    const again = runEvaluation();
    expect(again.all.containment).toEqual(evaluation.all.containment);
    expect(again.outcomes.map((outcome) => outcome.kind)).toEqual(evaluation.outcomes.map((outcome) => outcome.kind));
  });
});

describe("measured usefulness", () => {
  it("reports containment over the contacts the policy lets the agent finish, and over all non-emergency contacts", () => {
    const { containment, containmentOfAllNonEmergency, containable, nonEmergencies } = evaluation.all;
    expect(containment.of).toBe(containable);
    expect(containmentOfAllNonEmergency.of).toBe(nonEmergencies);
    expect(containment.count).toBe(containmentOfAllNonEmergency.count);
    expect(containment.value).toBeGreaterThan(0.5);
    expect(containment.value).toBeLessThan(1);
  });

  it("reports the held-out half as the honest, lower number: tuning flatters the half it was done on", () => {
    expect(evaluation.heldOut.containment.value).toBeLessThan(evaluation.tuned.containment.value);
    expect(evaluation.heldOut.overEscalation.value).toBeGreaterThan(evaluation.tuned.overEscalation.value);
  });

  it("contains with the right redirect, never a wrong one or one the policy forbids", () => {
    expect(evaluation.all.wrongContainment.count).toBe(0);
    for (const outcome of evaluation.outcomes.filter((entry) => entry.result.decision === "contain-and-redirect")) {
      expect(containableClasses).toContain(outcome.item.truth);
      expect(outcome.item.channel).toBe("voice");
    }
  });

  it("fills the confusion matrix with every item once", () => {
    const total = Object.values(evaluation.all.confusion).flatMap((row) => Object.values(row)).reduce((sum, value) => sum + value, 0);
    expect(total).toBe(evaluation.all.items);
    expect(evaluation.all.confusion.emergency.emergency).toBeGreaterThan(50);
  });

  it("breaks results down by language and by hard case, including the cost of caution", () => {
    expect(evaluation.all.byLanguage.find((row) => row.key === "fi")?.items).toBeGreaterThan(80);
    expect(evaluation.all.byTag["lexical-trap"]?.ok).toBe(0);
    expect(evaluation.all.byTag["hard-negative"]?.falseContainments).toBe(0);
    expect(evaluation.all.byTag["hard-negative"]?.ok).toBe(evaluation.all.byTag["hard-negative"]?.items);
  });
});

describe("modelled value of containing part of the 505,000", () => {
  it("prices 10, 25 and 50 percent with the published volume, an editable handling time and oversight", () => {
    const rows = valueTable(defaultValueAssumptions);
    expect(rows.map((row) => row.share)).toEqual([0.1, 0.25, 0.5]);
    const first = rows[0];
    expect(first.contacts).toBeCloseTo(actual2025.notBelongingToEmergencyNumber * 0.1, 6);
    expect(first.grossHours).toBeCloseTo((actual2025.notBelongingToEmergencyNumber * 0.1 * defaultValueAssumptions.handlingSeconds) / 3600, 6);
    expect(first.netHours).toBeCloseTo(first.grossHours * (1 - defaultValueAssumptions.oversightShare), 6);
    expect(first.fte).toBeCloseTo(first.netHours / defaultValueAssumptions.productiveHoursPerFte, 6);
    expect(rows[2].fte).toBeCloseTo(first.fte * 5, 6);
  });

  it("scales linearly with the handling time and shrinks with oversight", () => {
    const slow = valueRow(0.25, { ...defaultValueAssumptions, handlingSeconds: 120 });
    const fast = valueRow(0.25, { ...defaultValueAssumptions, handlingSeconds: 60 });
    expect(slow.fte).toBeCloseTo(fast.fte * 2, 6);
    expect(valueRow(0.25, { ...defaultValueAssumptions, oversightShare: 0.5 }).fte).toBeLessThan(fast.fte);
    expect(valueRow(0.25, { ...defaultValueAssumptions, oversightShare: 0 }).netHours).toBeCloseTo(valueRow(0.25, { ...defaultValueAssumptions, oversightShare: 0 }).grossHours, 6);
  });

  it("derives the FTE gap only from published figures", () => {
    const expected = actual2025.notifications / actual2025.notificationsPerDutyFte - actual2025.notifications / targets.notificationsPerDutyFte;
    expect(productivityGapFte()).toBeCloseTo(expected, 9);
    expect(productivityGapFte()).toBeGreaterThan(60);
    expect(productivityGapFte()).toBeLessThan(65);
  });

  it("ties the scenarios to the measured rate: a share above the measured containment is not reachable", () => {
    const rate = evaluation.all.containment.value;
    const rows = valueTable(defaultValueAssumptions, rate);
    for (const row of rows) expect(row.requiredContainableShare).toBeCloseTo(row.share / rate, 9);
    expect(rows[2].requiredContainableShare).toBeGreaterThan(rows[0].requiredContainableShare as number);
    expect(valueTable(defaultValueAssumptions)[0].requiredContainableShare).toBeNull();
  });

  it("includes the published average operator time per notification as the upper reference of the sensitivity grid", () => {
    const grid = sensitivityGrid();
    expect(grid).toHaveLength(5);
    expect(grid[4][0].handlingSeconds).toBe(Math.round(3600 / 7.3));
    expect(grid[4][2].fte).toBeGreaterThan(grid[0][2].fte * 10);
  });
});

it("keeps its thresholds as visible policy constants", () => {
  expect(thresholds.containScore).toBeGreaterThan(thresholds.recommendScore);
  expect(thresholds.containConfidence).toBeGreaterThan(thresholds.recommendConfidence);
  expect(thresholds.strikes).toBe(2);
});
