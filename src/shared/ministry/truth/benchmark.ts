import { actual2025, sources } from "../core/baseline.js";
import type { LangCode } from "../core/languages.js";
import type { SourceRef } from "../core/provenance.js";
import { createRng, percentile, wilsonInterval } from "../core/rng.js";
import { buildConditions, channelConditions, type ChannelCondition, type ChannelId, type Recogniser } from "./channel.js";
import { generateCorpus } from "./corpus.js";
import { analyse, processUtterance, type UtteranceResult } from "./pipeline.js";
import { defaultFlagPolicy, type FlagPolicy } from "./uncertainty.js";
import { corpusLanguages, perKind, perLanguage, type CorpusLang, type EntityKind } from "./types.js";

export interface Interval {
  value: number;
  low: number;
  high: number;
}

/** Additive counts of what happened to the entities the callers said. */
export interface EntityTally {
  total: number;
  correct: number;
  wrong: number;
  /** Not extracted at all: a visible gap, not a silent error. */
  missing: number;
  /** Correct entities that were flagged for read-back anyway (the cost of caution). */
  flaggedCorrect: number;
  /** Wrong and flagged: a read-back catches them. */
  caught: number;
  /** Wrong and not flagged. */
  silent: number;
}

/** Sums that allow a cluster-robust confidence interval for the WER ratio without keeping per-utterance data. */
export interface WerSums {
  utterances: number;
  refWords: number;
  substitutions: number;
  deletions: number;
  insertions: number;
  sumErrorsSquared: number;
  sumWordsSquared: number;
  sumErrorsTimesWords: number;
}

export interface Tally {
  calls: number;
  utterances: number;
  wer: WerSums;
  entities: EntityTally;
  byKind: Record<EntityKind, EntityTally>;
  /** Extracted entities flagged for read-back, including hallucinated ones. */
  flaggedEntities: number;
  spurious: { total: number; flagged: number };
  lid?: { correct: number; total: number };
}

export interface KindSummary extends EntityTally {
  accuracy: Interval;
  silentErrorRate: Interval;
  flagBurden: Interval;
}

export interface Summary {
  calls: number;
  utterances: number;
  entities: number;
  wer: Interval & Pick<WerSums, "refWords" | "substitutions" | "deletions" | "insertions">;
  /** Correct entities / entities said. */
  accuracy: Interval;
  /** Wrong entities / entities said. */
  wrongRate: Interval;
  missingRate: Interval;
  /** Wrong and not flagged / entities said. The key safety number. */
  silentErrorRate: Interval;
  /** Wrong and flagged / wrong. */
  catchRate: Interval;
  /** Correct but flagged / correct. */
  flagBurden: Interval;
  readbacksPerCall: number;
  spurious: { total: number; flagged: number };
  byKind: Record<EntityKind, KindSummary>;
  lid?: Interval;
}

const emptyEntityTally = (): EntityTally => ({
  total: 0, correct: 0, wrong: 0, missing: 0, flaggedCorrect: 0, caught: 0, silent: 0
});

export const emptyTally = (): Tally => ({
  calls: 0,
  utterances: 0,
  wer: {
    utterances: 0, refWords: 0, substitutions: 0, deletions: 0, insertions: 0,
    sumErrorsSquared: 0, sumWordsSquared: 0, sumErrorsTimesWords: 0
  },
  entities: emptyEntityTally(),
  byKind: perKind(emptyEntityTally),
  flaggedEntities: 0,
  spurious: { total: 0, flagged: 0 }
});

const addEntityTallies = (a: EntityTally, b: EntityTally): EntityTally => ({
  total: a.total + b.total,
  correct: a.correct + b.correct,
  wrong: a.wrong + b.wrong,
  missing: a.missing + b.missing,
  flaggedCorrect: a.flaggedCorrect + b.flaggedCorrect,
  caught: a.caught + b.caught,
  silent: a.silent + b.silent
});

export const addTallies = (tallies: readonly Tally[]): Tally =>
  tallies.reduce((sum, tally): Tally => ({
    calls: sum.calls + tally.calls,
    utterances: sum.utterances + tally.utterances,
    wer: {
      utterances: sum.wer.utterances + tally.wer.utterances,
      refWords: sum.wer.refWords + tally.wer.refWords,
      substitutions: sum.wer.substitutions + tally.wer.substitutions,
      deletions: sum.wer.deletions + tally.wer.deletions,
      insertions: sum.wer.insertions + tally.wer.insertions,
      sumErrorsSquared: sum.wer.sumErrorsSquared + tally.wer.sumErrorsSquared,
      sumWordsSquared: sum.wer.sumWordsSquared + tally.wer.sumWordsSquared,
      sumErrorsTimesWords: sum.wer.sumErrorsTimesWords + tally.wer.sumErrorsTimesWords
    },
    entities: addEntityTallies(sum.entities, tally.entities),
    byKind: perKind((kind) => addEntityTallies(sum.byKind[kind], tally.byKind[kind])),
    flaggedEntities: sum.flaggedEntities + tally.flaggedEntities,
    spurious: { total: sum.spurious.total + tally.spurious.total, flagged: sum.spurious.flagged + tally.spurious.flagged },
    ...(sum.lid || tally.lid
      ? { lid: { correct: (sum.lid?.correct ?? 0) + (tally.lid?.correct ?? 0), total: (sum.lid?.total ?? 0) + (tally.lid?.total ?? 0) } }
      : {})
  }), emptyTally());

const recordEntities = (tally: Tally, result: UtteranceResult) => {
  for (const entity of result.scored) {
    for (const bucket of [tally.entities, tally.byKind[entity.truth.kind]]) {
      bucket.total += 1;
      if (entity.outcome === "correct") {
        bucket.correct += 1;
        if (entity.flagged) bucket.flaggedCorrect += 1;
      } else if (entity.outcome === "wrong") {
        bucket.wrong += 1;
        if (entity.flagged) bucket.caught += 1;
        else bucket.silent += 1;
      } else {
        bucket.missing += 1;
      }
    }
    if (entity.flagged) tally.flaggedEntities += 1;
  }
  const flaggedSpurious = result.spurious.filter((entity) => entity.flag === "needs-readback").length;
  tally.spurious.total += result.spurious.length;
  tally.spurious.flagged += flaggedSpurious;
  tally.flaggedEntities += flaggedSpurious;
};

export const recordUtterance = (tally: Tally, result: UtteranceResult): void => {
  const { wer } = result;
  const errors = wer.substitutions + wer.deletions + wer.insertions;
  tally.utterances += 1;
  tally.wer.utterances += 1;
  tally.wer.refWords += wer.refWords;
  tally.wer.substitutions += wer.substitutions;
  tally.wer.deletions += wer.deletions;
  tally.wer.insertions += wer.insertions;
  tally.wer.sumErrorsSquared += errors * errors;
  tally.wer.sumWordsSquared += wer.refWords * wer.refWords;
  tally.wer.sumErrorsTimesWords += errors * wer.refWords;
  recordEntities(tally, result);
};

const proportion = (successes: number, total: number): Interval => wilsonInterval(successes, total);

/** Normal-approximation 95% interval of the WER ratio, treating each utterance as one cluster. */
const werInterval = (sums: WerSums): Interval => {
  const errors = sums.substitutions + sums.deletions + sums.insertions;
  const value = sums.refWords > 0 ? errors / sums.refWords : 0;
  if (sums.utterances < 2 || sums.refWords === 0) return { value, low: value, high: value };
  const residual = sums.sumErrorsSquared - 2 * value * sums.sumErrorsTimesWords + value * value * sums.sumWordsSquared;
  const variance = (Math.max(0, residual) / (sums.refWords * sums.refWords)) * (sums.utterances / (sums.utterances - 1));
  const margin = 1.96 * Math.sqrt(variance);
  return { value, low: Math.max(0, value - margin), high: value + margin };
};

const summariseKind = (tally: EntityTally): KindSummary => ({
  ...tally,
  accuracy: proportion(tally.correct, tally.total),
  silentErrorRate: proportion(tally.silent, tally.total),
  flagBurden: proportion(tally.flaggedCorrect, tally.correct)
});

export const summarise = (tally: Tally): Summary => {
  const { entities } = tally;
  return {
    calls: tally.calls,
    utterances: tally.utterances,
    entities: entities.total,
    wer: {
      ...werInterval(tally.wer),
      refWords: tally.wer.refWords,
      substitutions: tally.wer.substitutions,
      deletions: tally.wer.deletions,
      insertions: tally.wer.insertions
    },
    accuracy: proportion(entities.correct, entities.total),
    wrongRate: proportion(entities.wrong, entities.total),
    missingRate: proportion(entities.missing, entities.total),
    silentErrorRate: proportion(entities.silent, entities.total),
    catchRate: proportion(entities.caught, entities.wrong),
    flagBurden: proportion(entities.flaggedCorrect, entities.correct),
    readbacksPerCall: tally.calls > 0 ? tally.flaggedEntities / tally.calls : 0,
    spurious: tally.spurious,
    byKind: perKind((kind) => summariseKind(tally.byKind[kind])),
    ...(tally.lid ? { lid: proportion(tally.lid.correct, tally.lid.total) } : {})
  };
};

export interface BenchmarkOptions {
  seed?: number | string;
  callsPerLanguage?: number;
  conditions?: readonly ChannelCondition[];
  languages?: readonly CorpusLang[];
  policy?: FlagPolicy;
  /** The swap point: defaults to the assumed error channel. */
  recogniser?: Recogniser;
  /** Optional language-ID hook. Without it language-ID accuracy is not scored. */
  identify?: (text: string) => LangCode;
  onProgress?: (progress: BenchmarkProgress) => void;
}

export interface BenchmarkProgress {
  completed: number;
  total: number;
  fraction: number;
}

export interface BenchmarkCell {
  lang: CorpusLang;
  condition: ChannelId;
  /** The ASSUMED target WER the channel was asked to realise. */
  targetWer: number;
  tally: Tally;
  summary: Summary;
}

export interface BenchmarkGroup<Id extends string> {
  id: Id;
  /** The assumed target WERs of the cells in the group, weighted by reference words so that it is comparable with the realised WER. */
  meanTargetWer: number;
  tally: Tally;
  summary: Summary;
}

export interface LatencyReport {
  label: string;
  /** Utterances whose extraction and flagging were timed. */
  samples: number;
  p50Ms: number;
  p95Ms: number;
}

export interface CostLine {
  id: MeterRow["id"];
  label: string;
  unit: string;
  quantity: number;
  unitPriceEur: number;
  costEur: number;
}

export interface CostEstimate {
  currency: "EUR";
  label: string;
  /** A call in a language the Agency handles itself. */
  nativeCall: { lines: CostLine[]; totalEur: number };
  /** A call in a language that is interpreted, which also needs text translation. */
  interpretedCall: { lines: CostLine[]; totalEur: number };
  publishedCostPerNotificationEur: number;
  /** Native-call meter cost as a share of the published cost per notification. */
  nativeShareOfPublishedCost: number;
}

export interface BenchmarkResult {
  seed: number | string;
  callsPerLanguage: number;
  languages: CorpusLang[];
  /** The assumptions the run used, including every assumed WER. */
  conditions: ChannelCondition[];
  policy: FlagPolicy;
  cells: BenchmarkCell[];
  byCondition: BenchmarkGroup<ChannelId>[];
  byLanguage: BenchmarkGroup<CorpusLang>[];
  overall: BenchmarkGroup<"overall">;
  latency: LatencyReport;
  cost: CostEstimate;
  /** Wall-clock time of the run on this device. */
  durationMs: number;
}

export interface MeterRow {
  id: "speech-to-text" | "translation" | "llm-input" | "llm-output";
  label: string;
  unit: string;
  quantityPerCall: number;
  unitPriceEur: number;
  /** Translation is only needed for languages the Agency interprets. */
  appliesTo: "all" | "interpreted-languages";
  note: string;
}

/**
 * Illustrative list-price-class planning assumptions for the AI meters of one call. They are NOT a quote and NOT
 * measured; they are shown so the Ministry can replace them with the contracted Azure prices.
 */
export const meterAssumptions: readonly MeterRow[] = [
  {
    id: "speech-to-text", label: "Speech to text (real time)", unit: "audio minute", quantityPerCall: 3,
    unitPriceEur: 0.016, appliesTo: "all", note: "Assumes a 3-minute call at a price of roughly one euro per audio hour."
  },
  {
    id: "translation", label: "Text translation", unit: "1,000 characters", quantityPerCall: 1.5,
    unitPriceEur: 0.01, appliesTo: "interpreted-languages", note: "About 500 characters per spoken minute, for interpreted languages only."
  },
  {
    id: "llm-input", label: "Language model, input", unit: "1,000 tokens", quantityPerCall: 6,
    unitPriceEur: 0.0004, appliesTo: "all", note: "The running transcript is re-read on each extraction turn."
  },
  {
    id: "llm-output", label: "Language model, output", unit: "1,000 tokens", quantityPerCall: 1,
    unitPriceEur: 0.0016, appliesTo: "all", note: "Structured facts and short suggestions."
  }
];

export const estimateCost = (rows: readonly MeterRow[] = meterAssumptions): CostEstimate => {
  const price = (interpreted: boolean) => {
    const lines = rows
      .filter((row) => row.appliesTo === "all" || interpreted)
      .map((row): CostLine => ({
        id: row.id, label: row.label, unit: row.unit, quantity: row.quantityPerCall,
        unitPriceEur: row.unitPriceEur, costEur: row.quantityPerCall * row.unitPriceEur
      }));
    return { lines, totalEur: lines.reduce((sum, line) => sum + line.costEur, 0) };
  };
  const nativeCall = price(false);
  return {
    currency: "EUR",
    label: "Illustrative planning prices, not a quote",
    nativeCall,
    interpretedCall: price(true),
    publishedCostPerNotificationEur: actual2025.costPerNotificationEur,
    nativeShareOfPublishedCost: nativeCall.totalEur / actual2025.costPerNotificationEur
  };
};

export interface ReferenceMarker {
  id: string;
  label: string;
  detail: string;
  /** Qualitative anchors only: no third-party WER number is quoted. */
  kind: "qualitative";
  provenance: "published";
  source: SourceRef;
}

export const referenceMarkers: readonly ReferenceMarker[] = [
  {
    id: "eena-virve",
    label: "EENA AI project, Finnish pilot (South West Finland Rescue Department, 2024)",
    detail:
      "About four hours of selected rescue-service radio recordings were transcribed with Gladia's tool. Good-quality Finnish recordings gave readable transcripts, " +
      "but the low bitrate of Virve (TETRA) radio recordings was found insufficient, noise and overlapping speech reduced accuracy further, and the tool needed further work. " +
      "This lab plots no third-party word error rate, and radio audio is not the 112 caller line.",
    kind: "qualitative",
    provenance: "published",
    source: sources.eenaAiReport
  }
];

const defaultSeed = 112;
const defaultCallsPerLanguage = 25;
const yieldEveryUnits = 50;
const latencySampleEvery = 6;
const minTimedMs = 0.3;
const maxTimedRuns = 64;

/** Time a stage over repeated runs so that coarse browser timers still resolve it; returns the mean per run. */
const timeStage = (stage: () => unknown): number => {
  const started = performance.now();
  let runs = 0;
  let elapsed = 0;
  do {
    stage();
    runs += 1;
    elapsed = performance.now() - started;
  } while (elapsed < minTimedMs && runs < maxTimedRuns);
  return elapsed / runs;
};

/** Mean of the assumed WERs weighted by reference words: what the realised WER of the group should be if the channel is calibrated. */
const wordWeightedTarget = (cells: readonly BenchmarkCell[]): number => {
  const words = cells.reduce((sum, cell) => sum + cell.tally.wer.refWords, 0);
  return words > 0
    ? cells.reduce((sum, cell) => sum + cell.targetWer * cell.tally.wer.refWords, 0) / words
    : cells.reduce((sum, cell) => sum + cell.targetWer, 0) / cells.length;
};

function* benchmarkSteps(options: BenchmarkOptions): Generator<BenchmarkProgress, BenchmarkResult, undefined> {
  const {
    seed = defaultSeed, callsPerLanguage = defaultCallsPerLanguage, conditions = channelConditions,
    languages = corpusLanguages, policy = defaultFlagPolicy, recogniser, identify
  } = options;
  if (conditions.length === 0) throw new RangeError("At least one channel condition is required");
  if (languages.length === 0) throw new RangeError("At least one language is required");

  const started = performance.now();
  const corpus = generateCorpus({ seed, callsPerLanguage, languages });
  const total = corpus.length * conditions.length;
  const cellTallies = new Map<string, Tally>();
  const latencies: number[] = [];
  let utteranceCount = 0;
  let completed = 0;

  for (const condition of conditions) {
    for (const lang of languages) cellTallies.set(`${condition.id}|${lang}`, emptyTally());
    for (const call of corpus) {
      const tally = cellTallies.get(`${condition.id}|${call.lang}`)!;
      tally.calls += 1;
      for (const utterance of call.utterances) {
        const result = processUtterance({
          utterance, lang: call.lang, condition, policy, recogniser,
          rng: createRng(`${seed}:${condition.id}:${utterance.id}`)
        });
        recordUtterance(tally, result);
        if (identify) {
          tally.lid ??= { correct: 0, total: 0 };
          tally.lid.total += 1;
          if (identify(result.recognised.text) === call.lang) tally.lid.correct += 1;
        }
        if (utteranceCount % latencySampleEvery === 0) {
          latencies.push(timeStage(() => analyse(result.recognised, call.lang, policy)));
        }
        utteranceCount += 1;
      }
      completed += 1;
      yield { completed, total, fraction: completed / total };
    }
  }

  const cells: BenchmarkCell[] = conditions.flatMap((condition) => languages.map((lang): BenchmarkCell => {
    const tally = cellTallies.get(`${condition.id}|${lang}`)!;
    return { lang, condition: condition.id, targetWer: condition.targetWer[lang], tally, summary: summarise(tally) };
  }));
  const group = <Id extends string>(id: Id, members: readonly BenchmarkCell[]): BenchmarkGroup<Id> => {
    const tally = addTallies(members.map((cell) => cell.tally));
    return { id, meanTargetWer: wordWeightedTarget(members), tally, summary: summarise(tally) };
  };

  return {
    seed,
    callsPerLanguage,
    languages: [...languages],
    conditions: conditions.map((condition) => ({ ...condition })),
    policy,
    cells,
    byCondition: conditions.map((condition) => group(condition.id, cells.filter((cell) => cell.condition === condition.id))),
    byLanguage: languages.map((lang) => group(lang, cells.filter((cell) => cell.lang === lang))),
    overall: group("overall", cells),
    latency: {
      label: "Pipeline compute only (entity extraction and uncertainty flagging). ASR and translation latency are NOT measured here.",
      samples: latencies.length,
      p50Ms: percentile(latencies, 50),
      p95Ms: percentile(latencies, 95)
    },
    cost: estimateCost(),
    durationMs: performance.now() - started
  };
}

const nextTask = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * Run the benchmark: every language x condition cell is scored on a seeded synthetic corpus whose transcripts pass
 * through the recogniser (the assumed error channel unless a recogniser is supplied), entity extraction and uncertainty flagging.
 * Deterministic: the same options give the same numbers (the latency figures are timings and vary by device).
 * Yields to the event loop every 50 calls so that a UI can paint progress.
 */
export const runBenchmark = async (options: BenchmarkOptions = {}): Promise<BenchmarkResult> => {
  const steps = benchmarkSteps(options);
  for (let step = steps.next(); ; step = steps.next()) {
    if (step.done) return step.value;
    options.onProgress?.(step.value);
    if (step.value.completed % yieldEveryUnits === 0) await nextTask();
  }
};

export const runBenchmarkSync = (options: BenchmarkOptions = {}): BenchmarkResult => {
  const steps = benchmarkSteps(options);
  for (let step = steps.next(); ; step = steps.next()) {
    if (step.done) return step.value;
    options.onProgress?.(step.value);
  }
};

export interface SweepOptions {
  seed?: number | string;
  languages?: readonly CorpusLang[];
  callsPerLanguage?: number;
  /** Spacing of injected WER in percentage points. */
  step?: number;
  /** Highest injected WER in percentage points. */
  max?: number;
  policy?: FlagPolicy;
  /** Supplies the error mix, confidence model and entity multiplier; its target WER is overridden. Defaults to the telephone line. */
  condition?: ChannelCondition;
}

export interface SweepPoint {
  /** The WER the channel was asked to inject (a fraction). */
  injectedWer: number;
  /** Summary over all selected languages; `summary.wer.value` is the realised WER. */
  summary: Summary;
}

/** Entity accuracy, silent errors and flag burden as the injected WER rises. Reuses one set of random streams across points. */
export const sweepWer = (options: SweepOptions = {}): SweepPoint[] => {
  const {
    seed = defaultSeed, languages = corpusLanguages, callsPerLanguage = 12, step = 5, max = 50,
    policy = defaultFlagPolicy, condition = buildConditions()[1]
  } = options;
  if (!(step > 0)) throw new RangeError("step must be positive");
  const corpus = generateCorpus({ seed, callsPerLanguage, languages });
  const points: SweepPoint[] = [];
  for (let percent = 0; percent <= max + 1e-9; percent += step) {
    const swept: ChannelCondition = { ...condition, targetWer: perLanguage(() => percent / 100) };
    const tally = emptyTally();
    for (const call of corpus) {
      tally.calls += 1;
      for (const utterance of call.utterances) {
        recordUtterance(tally, processUtterance({
          utterance, lang: call.lang, condition: swept, policy, rng: createRng(`${seed}:sweep:${utterance.id}`)
        }));
      }
    }
    points.push({ injectedWer: percent / 100, summary: summarise(tally) });
  }
  return points;
};
