// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  actual2025, actualH12026, annualHoursReleased, costOverCapPercent, fteEquivalent,
  interpretedLanguageSharePercent, notBelongingSharePercent, operatorSecondsPerNotification,
  targets, throughputUpliftFromHandlingReductionPercent, throughputUpliftNeededPercent
} from "./baseline.js";
import { createRng, percentile, wilsonInterval } from "./rng.js";
import { azureSupportedLanguages, isAzureSupported, languages, requiresInterpreter } from "./languages.js";
import { coreScripts, firstRevealMs, lineEndMs, revealTimeline, scriptDurationMs } from "./scripts.js";

describe("published 112 baseline arithmetic", () => {
  it("is internally consistent with the published statistics", () => {
    expect(actual2025.notifications / 365).toBeCloseTo(actual2025.notificationsPerDay, -2);
    expect(actual2025.notifications / actual2025.notificationsPerDutyFte).toBeGreaterThan(490);
    expect(actual2025.notifications / actual2025.notificationsPerDutyFte).toBeLessThan(505);
    const interpreted = Object.values(actual2025.interpreted.byLanguage).reduce((sum, value) => sum + value, 0);
    expect(interpreted).toBeLessThan(actual2025.interpreted.calls);
  });

  it("derives the steering gaps the showcase quotes", () => {
    expect(throughputUpliftNeededPercent()).toBeCloseTo(14.4, 1);
    expect(throughputUpliftFromHandlingReductionPercent(0.15)).toBeCloseTo(17.6, 1);
    expect(costOverCapPercent()).toBeCloseTo(7.9, 1);
    expect(notBelongingSharePercent()).toBeCloseTo(19.0, 0);
    expect(interpretedLanguageSharePercent("Ukrainian")).toBeCloseTo(32.2, 1);
    expect(operatorSecondsPerNotification()).toBeCloseTo(493, 0);
    expect(actualH12026.meanAnswerSeconds).toBeLessThan(targets.meanAnswerSecondsBelow);
  });

  it("reproduces the case-study 18 FTE capacity illustration", () => {
    const hours = annualHoursReleased(2_700_000, 320, 0.15);
    expect(hours).toBe(36_000);
    expect(fteEquivalent(hours)).toBe(18);
  });

  it("rejects an impossible handling reduction", () => {
    expect(() => throughputUpliftFromHandlingReductionPercent(1)).toThrow(RangeError);
  });
});

describe("language support table", () => {
  it("states that Northern Sámi is unsupported and must go to a human", () => {
    expect(isAzureSupported("sme")).toBe(false);
    expect(requiresInterpreter("sme")).toBe(true);
    expect(azureSupportedLanguages).not.toContain("sme");
  });

  it("includes Ukrainian, the second most interpreted language", () => {
    expect(isAzureSupported("uk")).toBe(true);
    expect(languages.uk.interpretedCalls2025).toBe(594);
    expect(requiresInterpreter("fi")).toBe(false);
  });
});

describe("call scripts", () => {
  for (const script of Object.values(coreScripts)) {
    it(`${script.id} is well formed`, () => {
      let previousEnd = -1;
      for (const line of [...script.lines].sort((a, b) => a.startMs - b.startMs)) {
        expect(line.startMs).toBeGreaterThanOrEqual(previousEnd);
        expect(line.durationMs).toBeGreaterThan(0);
        previousEnd = lineEndMs(line);
        for (const reveal of line.reveals ?? []) {
          expect(line.text, `${line.id} span`).toContain(reveal.span);
          if (reveal.spanFi) expect(line.translations.fi, `${line.id} spanFi`).toContain(reveal.spanFi);
        }
        if (line.speaker === "caller" && line.lang !== "fi") {
          expect(line.translations.fi, line.id).toBeTruthy();
          expect(line.translations.en, line.id).toBeTruthy();
        }
      }
      expect(scriptDurationMs(script)).toBeGreaterThan(30_000);
      expect(firstRevealMs(script, "incident")).toBeDefined();
      expect(firstRevealMs(script, "location")).toBeDefined();
      expect(script.amlAtMs).toBeLessThan(10_000);
    });
  }

  it("orders reveals by time and flags the interpreter case", () => {
    const uk = coreScripts["uk-collapse-helsinki"];
    const timeline = revealTimeline(uk);
    expect(timeline.map((entry) => entry.atMs)).toEqual([...timeline.map((entry) => entry.atMs)].sort((a, b) => a - b));
    expect(uk.needsInterpreter).toBe(true);
    expect(coreScripts["fi-chest-pain-helsinki"].needsInterpreter).toBe(false);
  });
});

describe("seeded random numbers and statistics", () => {
  it("is reproducible and forks independent streams", () => {
    const a = createRng(42);
    const b = createRng(42);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
    const fork1 = createRng("x").fork("left");
    const fork2 = createRng("x").fork("right");
    expect(fork1.next()).not.toBe(fork2.next());
  });

  it("draws plausible distributions", () => {
    const rng = createRng(7);
    const triangular = Array.from({ length: 4000 }, () => rng.triangular(10, 20, 40));
    expect(Math.min(...triangular)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...triangular)).toBeLessThanOrEqual(40);
    const lognormal = Array.from({ length: 4000 }, () => rng.lognormal(300, 0.5));
    const average = lognormal.reduce((sum, value) => sum + value, 0) / lognormal.length;
    expect(average).toBeGreaterThan(280);
    expect(average).toBeLessThan(320);
  });

  it("computes Wilson intervals and percentiles", () => {
    const interval = wilsonInterval(95, 100);
    expect(interval.low).toBeLessThan(0.95);
    expect(interval.high).toBeGreaterThan(0.95);
    expect(wilsonInterval(0, 0).value).toBe(0);
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4], 100)).toBe(4);
  });
});
