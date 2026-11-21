import type { LangCode } from "../../../shared/ministry/core/languages";
import { createRng, mean, wilsonInterval, type Rng } from "../../../shared/ministry/core/rng";
import { heldOutSentences, unsupportedLanguageSentences } from "../../../shared/ministry/language/heldout-sentences";
import { identifyLanguage, routeForLanguage, type LanguageRoute } from "../../../shared/ministry/language";

export interface LanguageQuality {
  lang: LangCode;
  total: number;
  correct: number;
  /** Routed straight to the route this language should take. */
  direct: number;
  /** Sent to "confirm the language": the operator asks the caller. */
  confirm: number;
  /** Sent to any other route. */
  misrouted: number;
}

export interface QualitySummary {
  total: number;
  correct: number;
  accuracy: { value: number; low: number; high: number };
  routing: { direct: number; confirm: number; misrouted: number };
  byLanguage: LanguageQuality[];
  /** The first five words of every held-out sentence. */
  fragments: { total: number; correct: number; wrongNotAsked: number };
  /** Six languages the identifier does not know: how many sentences are NOT routed as a supported language. */
  unsupported: { total: number; guarded: number; byLanguage: { code: string; total: number; guarded: number }[] };
  /** Random letter drops and swaps stand in for recogniser errors; three seeds. */
  noise: { rate: number; runs: number[]; mean: number };
}

const NOISE_RATE = 0.1;
const NOISE_SEEDS = ["noise-a", "noise-b", "noise-c"] as const;
const FRAGMENT_WORDS = 5;

const expectedRoute = (lang: LangCode): LanguageRoute =>
  routeForLanguage({ top: lang, confidence: 1, needsMoreSpeech: false }).route;

const isLetter = (character: string): boolean => /\p{L}/u.test(character);

/** Each letter is dropped or replaced by another letter of the language with the given probability. */
const corrupt = (text: string, rate: number, rng: Rng, alphabet: readonly string[]): string => {
  let corrupted = "";
  for (const character of text) {
    if (!isLetter(character) || !rng.chance(rate)) corrupted += character;
    else if (rng.chance(0.5)) corrupted += rng.pick(alphabet);
  }
  return corrupted;
};

/**
 * Runs the real identifier and router over the held-out sentences. Everything here is synthetic text written for
 * the proof of concept and not reviewed by native speakers: it says nothing about real 112 audio.
 */
export const measureQuality = (): QualitySummary => {
  const codes = Object.keys(heldOutSentences) as LangCode[];
  const byLanguage = codes.map((lang): LanguageQuality => {
    const sentences = heldOutSentences[lang];
    const expected = expectedRoute(lang);
    const tally: LanguageQuality = { lang, total: sentences.length, correct: 0, direct: 0, confirm: 0, misrouted: 0 };
    for (const sentence of sentences) {
      const result = identifyLanguage(sentence);
      const route = routeForLanguage(result).route;
      if (result.top === lang) tally.correct += 1;
      if (route === expected) tally.direct += 1;
      else if (route === "confirm-language") tally.confirm += 1;
      else tally.misrouted += 1;
    }
    return tally;
  });
  const sum = (pick: (row: LanguageQuality) => number): number => byLanguage.reduce((total, row) => total + pick(row), 0);
  const total = sum((row) => row.total);
  const correct = sum((row) => row.correct);

  const fragments = { total: 0, correct: 0, wrongNotAsked: 0 };
  for (const lang of codes) {
    for (const sentence of heldOutSentences[lang]) {
      const result = identifyLanguage(sentence.split(/\s+/).slice(0, FRAGMENT_WORDS).join(" "));
      fragments.total += 1;
      if (result.top === lang) fragments.correct += 1;
      else if (routeForLanguage(result).route !== "confirm-language") fragments.wrongNotAsked += 1;
    }
  }

  const unsupportedByLanguage = Object.entries(unsupportedLanguageSentences).map(([code, sentences]) => ({
    code,
    total: sentences.length,
    guarded: sentences.filter((sentence) => {
      const route = routeForLanguage(identifyLanguage(sentence)).route;
      return route === "confirm-language" || route === "human-interpreter-now";
    }).length
  }));

  const alphabets = Object.fromEntries(codes.map((lang) => [
    lang, [...heldOutSentences[lang].join(" ").toLowerCase()].filter(isLetter)
  ])) as Record<LangCode, string[]>;
  const runs = NOISE_SEEDS.map((seed) => {
    const rng = createRng(seed);
    let hits = 0;
    for (const lang of codes) {
      for (const sentence of heldOutSentences[lang]) {
        if (identifyLanguage(corrupt(sentence, NOISE_RATE, rng, alphabets[lang])).top === lang) hits += 1;
      }
    }
    return hits / total;
  });

  return {
    total,
    correct,
    accuracy: wilsonInterval(correct, total),
    routing: {
      direct: sum((row) => row.direct), confirm: sum((row) => row.confirm), misrouted: sum((row) => row.misrouted)
    },
    byLanguage,
    fragments,
    unsupported: {
      total: unsupportedByLanguage.reduce((count, entry) => count + entry.total, 0),
      guarded: unsupportedByLanguage.reduce((count, entry) => count + entry.guarded, 0),
      byLanguage: unsupportedByLanguage
    },
    noise: { rate: NOISE_RATE, runs, mean: mean(runs) }
  };
};

let cached: QualitySummary | undefined;

/** The summary is computed once per page load, in the browser, in a few milliseconds. */
export const qualitySummary = (): QualitySummary => (cached ??= measureQuality());
