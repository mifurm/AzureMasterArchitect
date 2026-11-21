import { createRng, type Rng } from "../core/rng.js";
import { parseSpokenAddress, resolveDetailed, resolverSettings, topCandidates, type AddressCandidate } from "./address.js";
import { addressEvalSet, outOfScopeUtterances, type LabelledUtterance } from "./address-eval-set.js";
import { proportion, type Proportion } from "./stats.js";

/**
 * MEASURED evaluation of the address resolver on the labelled synthetic set (address-eval-set.ts).
 *
 * The set is small, in-house, typed (no speech recognition noise) and synthetic, so these numbers say how the
 * resolver behaves on the cases we thought of, not how it would behave on real calls. The "held-out" half was written
 * before tuning and never used to change the resolver; the "tuned" half was used while building it.
 */

export type { Proportion } from "./stats.js";

/** An answer at or above this score counts as "asserting an address" for utterances that contain none. */
export const assertedFrom = 0.5;

export type Outcome = "top1" | "top3" | "miss" | "ambiguous-ok" | "ambiguous-miss" | "none-ok" | "none-asserted";

export interface UtteranceOutcome {
  utterance: LabelledUtterance;
  candidates: readonly AddressCandidate[];
  outcome: Outcome;
  /** Top score is at or above the confident threshold and the top answer is wrong (or there is no address). */
  falseConfident: boolean;
  confident: boolean;
}

const isCorrect = (candidate: AddressCandidate | undefined, utterance: LabelledUtterance): boolean =>
  candidate !== undefined && utterance.gold.includes(candidate.entry.id) && candidate.houseNumber === utterance.houseNumber;

export const judgeUtterance = (utterance: LabelledUtterance, candidates: readonly AddressCandidate[]): UtteranceOutcome => {
  const top = candidates[0];
  const confident = top !== undefined && top.confidence >= resolverSettings.confidentFrom;
  let outcome: Outcome;
  let correctTop: boolean;

  if (utterance.gold.length === 0) {
    const asserted = top !== undefined && top.confidence >= assertedFrom;
    outcome = asserted ? "none-asserted" : "none-ok";
    correctTop = !asserted;
  } else if (utterance.gold.length > 1) {
    const tied = new Set(topCandidates(candidates).map((candidate) => candidate.entry.id));
    const sameSet = tied.size === utterance.gold.length && utterance.gold.every((id) => tied.has(id));
    const numberOk = candidates[0]?.houseNumber === utterance.houseNumber;
    const ok = sameSet && numberOk && !confident;
    outcome = ok ? "ambiguous-ok" : "ambiguous-miss";
    correctTop = false;
  } else if (isCorrect(top, utterance)) {
    outcome = "top1";
    correctTop = true;
  } else if (candidates.slice(0, 3).some((candidate) => isCorrect(candidate, utterance))) {
    outcome = "top3";
    correctTop = false;
  } else {
    outcome = "miss";
    correctTop = false;
  }
  // A confident answer is wrong unless it is the single gold answer. For ambiguous or address-free utterances any confident answer is wrong.
  const confidentRight = confident && utterance.gold.length === 1 && correctTop;
  return { utterance, candidates, outcome, confident, falseConfident: confident && !confidentRight };
};

export interface SplitMetrics {
  utterances: number;
  /** Utterances with exactly one correct address. */
  unambiguous: number;
  top1: Proportion;
  top3: Proportion;
  /** Utterances where several addresses are equally possible: correctly returned as a tie below the confident score. */
  ambiguous: Proportion;
  /** Utterances with no resolvable address: no answer scoring at or above `assertedFrom`. */
  noAddress: Proportion;
  /** Over all utterances: the top answer scored at or above the confident threshold and was wrong. */
  falseConfident: Proportion;
  /** Of the utterances where the top answer was confident, how many of those answers were wrong. */
  confidentAnswers: { total: number; wrong: number };
}

export interface ResolverEvaluation {
  provenance: "measured";
  confidentFrom: number;
  tuned: SplitMetrics;
  heldOut: SplitMetrics;
  /** Tuned and held-out together. */
  all: SplitMetrics;
  /** Known limitations (intersections, landmarks, digit-by-digit numbers). Never mixed into the numbers above. */
  outOfScope: SplitMetrics;
  byLanguage: { lang: LabelledUtterance["lang"]; unambiguous: number; top1: Proportion }[];
  outcomes: UtteranceOutcome[];
  outOfScopeOutcomes: UtteranceOutcome[];
  /** Median time to resolve one utterance on this machine, in microseconds. */
  medianResolveMicros: number;
}

const summarise = (outcomes: readonly UtteranceOutcome[]): SplitMetrics => {
  const unambiguous = outcomes.filter((item) => item.utterance.gold.length === 1);
  const ambiguous = outcomes.filter((item) => item.utterance.gold.length > 1);
  const none = outcomes.filter((item) => item.utterance.gold.length === 0);
  const confident = outcomes.filter((item) => item.confident);
  return {
    utterances: outcomes.length,
    unambiguous: unambiguous.length,
    top1: proportion(unambiguous.filter((item) => item.outcome === "top1").length, unambiguous.length),
    top3: proportion(unambiguous.filter((item) => item.outcome === "top1" || item.outcome === "top3").length, unambiguous.length),
    ambiguous: proportion(ambiguous.filter((item) => item.outcome === "ambiguous-ok").length, ambiguous.length),
    noAddress: proportion(none.filter((item) => item.outcome === "none-ok").length, none.length),
    falseConfident: proportion(outcomes.filter((item) => item.falseConfident).length, outcomes.length),
    confidentAnswers: { total: confident.length, wrong: confident.filter((item) => item.falseConfident).length }
  };
};

/** Runs the resolver over the labelled set and reports every number with its Wilson 95% interval. */
export const evaluateResolver = (
  set: readonly LabelledUtterance[] = addressEvalSet, limits: readonly LabelledUtterance[] = outOfScopeUtterances
): ResolverEvaluation => {
  const timings: number[] = [];
  const run = (utterance: LabelledUtterance) => {
    const started = performance.now();
    const { candidates } = resolveDetailed(utterance.text, { lang: utterance.lang });
    timings.push((performance.now() - started) * 1000);
    return judgeUtterance(utterance, candidates);
  };
  const outcomes = set.map(run);
  const outOfScopeOutcomes = limits.map(run);
  const sorted = [...timings].sort((a, b) => a - b);
  const languages = [...new Set(set.map((item) => item.lang))];
  return {
    provenance: "measured",
    confidentFrom: resolverSettings.confidentFrom,
    tuned: summarise(outcomes.filter((item) => item.utterance.split === "tuned")),
    heldOut: summarise(outcomes.filter((item) => item.utterance.split === "held-out")),
    all: summarise(outcomes),
    outOfScope: summarise(outOfScopeOutcomes),
    byLanguage: languages.map((lang) => {
      const items = outcomes.filter((item) => item.utterance.lang === lang && item.utterance.gold.length === 1);
      return { lang, unambiguous: items.length, top1: proportion(items.filter((item) => item.outcome === "top1").length, items.length) };
    }),
    outcomes,
    outOfScopeOutcomes,
    medianResolveMicros: sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0
  };
};

// --- Noise stress test ---------------------------------------------------------------------------------------------

export interface NoiseLevel {
  /** Number of random character edits applied to the street name. */
  edits: number;
  top1: Proportion;
  /** Wrong answers that still scored at or above the confident threshold, over all trials. */
  falseConfident: Proportion;
}

export interface NoiseEvaluation {
  provenance: "measured";
  /** The noise is synthetic: random character deletions, substitutions, insertions and swaps in the street word. */
  note: string;
  seed: string;
  trialsPerLevel: number;
  levels: NoiseLevel[];
}

const LATIN = "abcdefghijklmnopqrstuvwxyzäö";
const CYRILLIC = "абвгдежзиклмнопрстуфхцчшяюыэіїє";

const corrupt = (word: string, edits: number, rng: Rng): string => {
  const alphabet = /\p{Script=Cyrillic}/u.test(word) ? CYRILLIC : LATIN;
  const letters = [...word];
  for (let edit = 0; edit < edits && letters.length > 2; edit += 1) {
    const at = rng.int(0, letters.length - 1);
    const kind = rng.int(0, 3);
    if (kind === 0) letters.splice(at, 1);
    else if (kind === 1) letters[at] = alphabet[rng.int(0, alphabet.length - 1)];
    else if (kind === 2) letters.splice(at, 0, alphabet[rng.int(0, alphabet.length - 1)]);
    else if (at + 1 < letters.length) [letters[at], letters[at + 1]] = [letters[at + 1], letters[at]];
  }
  return letters.join("");
};

/**
 * How the resolver degrades when the street name is garbled: every unambiguous in-scope utterance is run `repetitions`
 * times per level with `edits` random character edits in the street word (seeded, so the result is reproducible).
 * The edits are SYNTHETIC noise, not the errors of a real recogniser.
 */
export const evaluateNoise = (
  options: { seed?: string; repetitions?: number; maxEdits?: number; set?: readonly LabelledUtterance[] } = {}
): NoiseEvaluation => {
  const { seed = "address-noise", repetitions = 2, maxEdits = 4, set = addressEvalSet } = options;
  const targets = set.filter((item) => item.gold.length === 1).flatMap((item) => {
    const heard = parseSpokenAddress(item.text, { lang: item.lang }).street?.heard;
    return heard && item.text.includes(heard) ? [{ item, heard }] : [];
  });
  const levels: NoiseLevel[] = [];
  for (let edits = 0; edits <= maxEdits; edits += 1) {
    const rng = createRng(`${seed}:${edits}`);
    let correct = 0;
    let wrongConfident = 0;
    let trials = 0;
    for (const { item, heard } of targets) {
      for (let repetition = 0; repetition < (edits === 0 ? 1 : repetitions); repetition += 1) {
        const text = edits === 0 ? item.text : item.text.replace(heard, corrupt(heard, edits, rng));
        const outcome = judgeUtterance(item, resolveDetailed(text, { lang: item.lang }).candidates);
        trials += 1;
        if (outcome.outcome === "top1") correct += 1;
        if (outcome.falseConfident) wrongConfident += 1;
      }
    }
    levels.push({ edits, top1: proportion(correct, trials), falseConfident: proportion(wrongConfident, trials) });
  }
  return {
    provenance: "measured",
    note: "Synthetic noise: random character deletions, substitutions, insertions and swaps in the street word. Not the errors of a real speech recogniser.",
    seed,
    trialsPerLevel: levels[0]?.top1.total ?? 0,
    levels
  };
};
