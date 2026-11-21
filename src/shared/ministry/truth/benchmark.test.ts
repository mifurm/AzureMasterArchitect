// @vitest-environment node

import { describe, expect, it } from "vitest";
import { sources } from "../core/baseline.js";
import { buildConditions, defaultChannelAssumptions, type Recogniser } from "./channel.js";
import {
  addTallies, emptyTally, estimateCost, meterAssumptions, referenceMarkers, runBenchmark, runBenchmarkSync, summarise,
  sweepWer, type BenchmarkResult, type Interval
} from "./benchmark.js";
import { defaultFlagPolicy } from "./uncertainty.js";
import { corpusLanguages, entityKinds, type ChannelToken } from "./types.js";

const stable = (result: BenchmarkResult) => ({
  seed: result.seed, cells: result.cells, byCondition: result.byCondition, byLanguage: result.byLanguage, overall: result.overall
});

const intervalsOf = (summary: ReturnType<typeof summarise>): Interval[] => [
  summary.wer, summary.accuracy, summary.wrongRate, summary.missingRate, summary.silentErrorRate, summary.catchRate, summary.flagBurden,
  ...entityKinds.flatMap((kind) => [summary.byKind[kind].accuracy, summary.byKind[kind].silentErrorRate, summary.byKind[kind].flagBurden])
];

describe("default benchmark", () => {
  const result = runBenchmarkSync({});

  it("covers 6 languages x 4 conditions with 25 calls each and scores every entity", () => {
    expect(result.cells).toHaveLength(24);
    expect(result.languages).toEqual(corpusLanguages);
    expect(result.conditions.map((condition) => condition.id)).toEqual(["studio", "telephony-8k", "noisy-street", "overlap-crying"]);
    expect(result.overall.summary).toMatchObject({ calls: 600, utterances: 1800, entities: 2400 });
    for (const cell of result.cells) expect(cell.summary).toMatchObject({ calls: 25, utterances: 75, entities: 100 });
  });

  it("is deterministic and changes with the seed", () => {
    expect(stable(runBenchmarkSync({}))).toEqual(stable(result));
    expect(stable(runBenchmarkSync({ seed: 113 })).cells).not.toEqual(stable(result).cells);
  });

  it("keeps every count consistent: correct + wrong + missing, caught + silent = wrong", () => {
    for (const group of [...result.cells, ...result.byCondition, ...result.byLanguage, result.overall]) {
      const { entities, byKind } = group.tally;
      expect(entities.correct + entities.wrong + entities.missing).toBe(entities.total);
      expect(entities.caught + entities.silent).toBe(entities.wrong);
      expect(entities.flaggedCorrect).toBeLessThanOrEqual(entities.correct);
      for (const field of ["total", "correct", "wrong", "missing", "caught", "silent", "flaggedCorrect"] as const) {
        expect(entityKinds.reduce((sum, kind) => sum + byKind[kind][field], 0)).toBe(entities[field]);
      }
    }
  });

  it("never reports more silent errors than wrong entities", () => {
    for (const cell of result.cells) {
      expect(cell.summary.silentErrorRate.value).toBeLessThanOrEqual(cell.summary.wrongRate.value);
    }
    expect(result.overall.summary.catchRate.value).toBeGreaterThan(0.7);
  });

  it("gives sane confidence intervals around every estimate", () => {
    for (const group of [...result.cells, ...result.byCondition, ...result.byLanguage, result.overall]) {
      for (const interval of intervalsOf(group.summary)) {
        expect(interval.low).toBeGreaterThanOrEqual(0);
        expect(interval.low).toBeLessThanOrEqual(interval.value + 1e-12);
        expect(interval.high).toBeGreaterThanOrEqual(interval.value - 1e-12);
      }
    }
    for (const cell of result.cells) expect(cell.summary.wer.high).toBeGreaterThan(cell.summary.wer.low);
  });

  it("narrows the intervals when more calls are scored", () => {
    const small = runBenchmarkSync({ callsPerLanguage: 5, languages: ["fi"], conditions: [result.conditions[1]] });
    const large = runBenchmarkSync({ callsPerLanguage: 80, languages: ["fi"], conditions: [result.conditions[1]] });
    const width = (summary: ReturnType<typeof summarise>) => summary.accuracy.high - summary.accuracy.low;
    expect(width(large.overall.summary)).toBeLessThan(width(small.overall.summary) * 0.6);
    expect(large.overall.summary.wer.high - large.overall.summary.wer.low)
      .toBeLessThan(small.overall.summary.wer.high - small.overall.summary.wer.low);
  });

  it("shows accuracy falling and word errors rising from studio to overlap", () => {
    const [studio, , , overlap] = result.byCondition;
    expect(studio.summary.accuracy.value).toBeGreaterThan(overlap.summary.accuracy.value);
    expect(studio.summary.wer.value).toBeLessThan(overlap.summary.wer.value);
    expect(studio.meanTargetWer).toBeLessThan(overlap.meanTargetWer);
  });

  it("realises word error rates close to the assumed targets", () => {
    const deviations = result.cells.map((cell) => Math.abs(cell.summary.wer.value - cell.targetWer));
    expect(Math.max(...deviations)).toBeLessThan(0.07);
    expect(deviations.reduce((sum, value) => sum + value, 0) / deviations.length).toBeLessThan(0.02);
    for (const group of [...result.byCondition, result.overall]) {
      expect(Math.abs(group.summary.wer.value - group.meanTargetWer), group.id).toBeLessThan(0.02);
    }
  });

  it("weights the assumed WER of a group by reference words so that it is comparable with the realised WER", () => {
    const cells = result.cells.filter((cell) => cell.condition === "studio");
    const words = cells.reduce((sum, cell) => sum + cell.tally.wer.refWords, 0);
    const expected = cells.reduce((sum, cell) => sum + cell.targetWer * cell.tally.wer.refWords, 0) / words;
    expect(result.byCondition[0].meanTargetWer).toBeCloseTo(expected, 12);
    expect(result.byCondition[0].meanTargetWer).not.toBeCloseTo(cells.reduce((sum, cell) => sum + cell.targetWer, 0) / cells.length, 4);
  });

  it("omits language-ID accuracy unless a hook is supplied", () => {
    expect(result.overall.summary.lid).toBeUndefined();
    const withHook = runBenchmarkSync({ callsPerLanguage: 4, identify: () => "fi" });
    expect(withHook.overall.summary.lid?.value).toBeCloseTo(1 / 6, 10);
    expect(withHook.byLanguage.find((group) => group.id === "fi")?.summary.lid?.value).toBe(1);
    expect(withHook.byLanguage.find((group) => group.id === "ar")?.summary.lid?.value).toBe(0);
  });

  it("measures the pipeline stage latency and says what it excludes", () => {
    expect(result.latency.samples).toBeGreaterThanOrEqual(1800 / 6);
    expect(result.latency.p50Ms).toBeGreaterThan(0);
    expect(result.latency.p95Ms).toBeGreaterThanOrEqual(result.latency.p50Ms);
    expect(result.latency.label).toMatch(/Pipeline compute only/);
    expect(result.latency.label).toMatch(/ASR and translation latency are NOT measured/);
    expect(result.durationMs).toBeGreaterThan(0);
  });

  it("finishes the default run in under 1.5 seconds", () => {
    const started = performance.now();
    runBenchmarkSync({});
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe("policy and recogniser", () => {
  const base = { callsPerLanguage: 40, conditions: [buildConditions()[2]] };

  it("trades silent errors against read-back burden when the policy changes", () => {
    const standard = runBenchmarkSync(base).overall.summary;
    const strict = runBenchmarkSync({ ...base, policy: { ...defaultFlagPolicy, tokenConfidence: 0.95, digitConfidence: 0.95 } }).overall.summary;
    const lax = runBenchmarkSync({ ...base, policy: { ...defaultFlagPolicy, tokenConfidence: 0.2, digitConfidence: 0.2 } }).overall.summary;
    expect(strict.flagBurden.value).toBeGreaterThan(standard.flagBurden.value);
    expect(strict.silentErrorRate.value).toBeLessThanOrEqual(standard.silentErrorRate.value);
    expect(lax.flagBurden.value).toBeLessThan(standard.flagBurden.value);
    expect(lax.silentErrorRate.value).toBeGreaterThan(standard.silentErrorRate.value);
  });

  it("shows what the cheap format checks buy", () => {
    const withChecks = runBenchmarkSync(base).overall.summary;
    const without = runBenchmarkSync({ ...base, policy: { ...defaultFlagPolicy, flagImplausible: false } }).overall.summary;
    expect(without.silentErrorRate.value).toBeGreaterThan(withChecks.silentErrorRate.value);
  });

  it("raises silent errors when the recogniser is blind to its own mistakes", () => {
    const standard = runBenchmarkSync(base).overall.summary;
    const blind = runBenchmarkSync({
      callsPerLanguage: 40,
      conditions: [buildConditions({ ...defaultChannelAssumptions, errorRecall: 0.1 })[2]]
    }).overall.summary;
    expect(blind.silentErrorRate.value).toBeGreaterThan(standard.silentErrorRate.value * 1.5);
  });

  it("accepts any recogniser at the swap point: a perfect one scores 100 percent with no silent errors", () => {
    const perfect: Recogniser = ({ utterance }) => {
      const tokens: ChannelToken[] = utterance.reference.toLowerCase().match(/[\p{L}\p{N}+']+/gu)!.map((text) => ({
        text, confidence: 1, corrupted: false, refIndex: -1
      }));
      return { text: tokens.map((token) => token.text).join(" "), tokens };
    };
    const summary = runBenchmarkSync({ callsPerLanguage: 20, recogniser: perfect }).overall.summary;
    expect(summary.accuracy.value).toBe(1);
    expect(summary.wer.value).toBe(0);
    expect(summary.silentErrorRate.value).toBe(0);
    expect(summary.flagBurden.value).toBe(0);
  });

  it("rejects an empty selection", () => {
    expect(() => runBenchmarkSync({ conditions: [] })).toThrow(RangeError);
    expect(() => runBenchmarkSync({ languages: [] })).toThrow(RangeError);
    expect(() => runBenchmarkSync({ callsPerLanguage: -2 })).toThrow(RangeError);
  });
});

describe("asynchronous run", () => {
  it("reports progress, yields, and gives the same numbers as the synchronous run", async () => {
    const progress: number[] = [];
    const result = await runBenchmark({ callsPerLanguage: 10, onProgress: (step) => progress.push(step.fraction) });
    expect(progress).toHaveLength(6 * 10 * 4);
    expect(progress[progress.length - 1]).toBe(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(stable(result)).toEqual(stable(runBenchmarkSync({ callsPerLanguage: 10 })));
  });
});

describe("tally arithmetic", () => {
  it("adds tallies and summarises an empty tally without dividing by zero", () => {
    const left = runBenchmarkSync({ callsPerLanguage: 6, languages: ["fi"] }).overall.tally;
    const right = runBenchmarkSync({ callsPerLanguage: 6, languages: ["ar"] }).overall.tally;
    const both = addTallies([left, right]);
    expect(both.calls).toBe(left.calls + right.calls);
    expect(both.entities.total).toBe(left.entities.total + right.entities.total);
    expect(both.wer.refWords).toBe(left.wer.refWords + right.wer.refWords);
    const empty = summarise(emptyTally());
    expect(empty.accuracy.value).toBe(0);
    expect(empty.wer.value).toBe(0);
    expect(empty.readbacksPerCall).toBe(0);
  });
});

describe("WER sweep", () => {
  const sweep = sweepWer({});

  it("injects 0 to 50 percent in steps of 5 and realises what it injects", () => {
    expect(sweep.map((point) => Math.round(point.injectedWer * 100))).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
    for (const point of sweep) expect(Math.abs(point.summary.wer.value - point.injectedWer)).toBeLessThan(0.03);
  });

  it("has perfect accuracy with no errors injected, and accuracy that falls as WER rises", () => {
    expect(sweep[0].summary.accuracy.value).toBe(1);
    expect(sweep[0].summary.silentErrorRate.value).toBe(0);
    expect(sweep[sweep.length - 1].summary.accuracy.value).toBeLessThan(0.4);
    for (let index = 1; index < sweep.length; index += 1) {
      expect(sweep[index].summary.accuracy.value).toBeLessThanOrEqual(sweep[index - 1].summary.accuracy.value + 0.03);
    }
  });

  it("keeps silent errors at or below wrong entities and below one in ten", () => {
    for (const point of sweep) {
      expect(point.summary.silentErrorRate.value).toBeLessThanOrEqual(point.summary.wrongRate.value);
      expect(point.summary.silentErrorRate.value).toBeLessThan(0.1);
    }
  });

  it("is deterministic and honours step, max and the confidence assumptions", () => {
    expect(sweepWer({})).toEqual(sweep);
    expect(sweepWer({ step: 10, max: 30, callsPerLanguage: 4, languages: ["fi"] }).map((point) => point.injectedWer)).toEqual([0, 0.1, 0.2, 0.3]);
    const blind = sweepWer({ condition: buildConditions({ ...defaultChannelAssumptions, errorRecall: 0.1 })[1] });
    const mean = (points: typeof sweep) => points.reduce((sum, point) => sum + point.summary.silentErrorRate.value, 0) / points.length;
    expect(mean(blind)).toBeGreaterThan(mean(sweep) * 1.3);
    expect(() => sweepWer({ step: 0 })).toThrow(RangeError);
  });

  it("runs in well under 1.5 seconds", () => {
    const started = performance.now();
    sweepWer({});
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe("cost model and reference markers", () => {
  it("prices a call from audio minutes, characters and tokens", () => {
    const cost = estimateCost();
    const expected = meterAssumptions.filter((row) => row.appliesTo === "all").reduce((sum, row) => sum + row.quantityPerCall * row.unitPriceEur, 0);
    expect(cost.nativeCall.totalEur).toBeCloseTo(expected, 12);
    expect(cost.interpretedCall.totalEur).toBeGreaterThan(cost.nativeCall.totalEur);
    expect(cost.nativeCall.lines.map((line) => line.id)).toEqual(["speech-to-text", "llm-input", "llm-output"]);
    expect(cost.interpretedCall.lines.map((line) => line.id)).toContain("translation");
    expect(cost.publishedCostPerNotificationEur).toBe(27.4);
    expect(cost.nativeShareOfPublishedCost).toBeCloseTo(cost.nativeCall.totalEur / 27.4, 12);
    expect(cost.label).toMatch(/not a quote/);
    expect(runBenchmarkSync({ callsPerLanguage: 1 }).cost).toEqual(cost);
  });

  it("anchors only on the qualitative, sourced EENA finding and quotes no third-party WER", () => {
    expect(referenceMarkers).toHaveLength(1);
    const [marker] = referenceMarkers;
    expect(marker).toMatchObject({ kind: "qualitative", provenance: "published", source: sources.eenaAiReport });
    expect(marker.detail).toMatch(/Virve/);
    expect(`${marker.label} ${marker.detail}`).not.toMatch(/\d+(?:[.,]\d+)?\s?%/);
  });
});
