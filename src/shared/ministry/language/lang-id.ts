/**
 * Explainable language identification for emergency-call transcripts.
 *
 * The identifier decides among the seven languages of the Northstar 112 showcase (fi, sv, en, ru, uk, ar, sme).
 * It is deliberately small, deterministic and inspectable, and it works on TEXT (an ASR transcript or typed
 * text). It does not hear audio.
 *
 * 1. Script gate (hard pre-filter). Letters are counted per Unicode script. The dominant script restricts the
 *    candidates: Latin -> fi, sv, en, sme; Cyrillic -> ru, uk; Arabic -> ar. Any other script is "unknown".
 *    Letters that none of the supported languages uses (for example Persian "ک ی" in Arabic script) also give
 *    "unknown", so Persian, Urdu, Serbian or Turkish text is not silently labelled as a supported language.
 * 2. Within a script, a naive-Bayes model combines three families of features, each estimated from the embedded
 *    training snippets (training-text.ts) with add-k smoothing:
 *    - letters: distinctive letters (ї є і ґ vs ы э ъ ё, ä ö å, á č đ ŋ š ŧ ž) are simply the letters with the
 *      largest likelihood ratio;
 *    - character trigrams over word-padded text ("_ab", "abc", "bc_");
 *    - function words (pronouns, auxiliaries, conjunctions), each seeded with one pseudo-occurrence in its own
 *      language so that curated words count even when the small training text happens to omit them.
 *    The family log-likelihoods are weighted (overlapping trigrams are not independent) and turned into
 *    probabilities with a softmax. Features never seen in training carry no evidence.
 * 3. Honest confidence. `confidence` is the posterior of the top language, scaled down for short input, for mixed
 *    scripts and for text with few function words (names and addresses, or a language that is not supported).
 *    Short input sets `needsMoreSpeech`; it never becomes a confident guess.
 *
 * Limitations that matter in a real 112 deployment:
 * - Only seven labels exist. Text in another language is assigned to the nearest known one. A distant language
 *   (German, Turkish, Somali) has few matching function words and so gets a low confidence, but a close relative
 *   (Danish or Norwegian next to Swedish, Estonian next to Finnish, Bulgarian next to Russian) stays confidently
 *   mislabelled unless the text contains letters that no supported language uses.
 * - Northern Sámi is recognised from Sámi text. Azure Speech and Translator cannot produce Sámi text from
 *   audio, so in a live call this verdict would have to come from a Sámi-aware component or from the operator.
 * - The training snippets and every accuracy figure derived from them are synthetic. They say nothing about
 *   real 112 audio, accents, stress, background noise or dialect.
 */
import { isAzureSupported, languageList, languages, type LangCode, type LanguageInfo } from "../core/languages.js";
import { foreignLetters, functionWords } from "./lexicon.js";
import { trainingText, type TrainedLanguage } from "./training-text.js";

export type DetectedScript = LanguageInfo["script"] | "other" | "none";

export interface LanguageProbability {
  lang: LangCode;
  probability: number;
}

export type EvidenceKind = "script" | "letter" | "ngram" | "word";

/** One reason behind the verdict, for display next to the result. */
export interface EvidenceFeature {
  kind: EvidenceKind;
  /** The letter, word or character trigram as found in the text, lower-cased; "_" marks a word boundary. */
  feature: string;
  /** How often the feature occurs in the text. */
  count: number;
  /**
   * Contribution to the log-likelihood ratio of the top language against the runner-up, in nats (positive
   * supports the top language). For the script gate it is ln(languages / candidates), the information gained.
   */
  weight: number;
}

export interface LanguageIdResult {
  /** The most probable language, or "unknown" when the text is in a script or alphabet no supported language uses. */
  top: LangCode | "unknown";
  /** Posterior over all seven languages; sums to 1. Languages excluded by the script gate have probability 0. */
  probabilities: Record<LangCode, number>;
  /** Trust in `top` in [0, 1]: the posterior scaled down for short input, mixed scripts and few function words. */
  confidence: number;
  /** Probability of the best language minus that of the runner-up. */
  margin: number;
  /** The most probable languages, best first, at most three, probability above zero. Empty for "unknown". */
  alternatives: LanguageProbability[];
  script: DetectedScript;
  /** True when Azure offers speech recognition and translation for `top`; false for "unknown". */
  supportedByAzure: boolean;
  /** True when the text is too short to be reliable: fewer than MIN_LETTERS letters or MIN_WORDS words. */
  needsMoreSpeech: boolean;
  /** The script gate followed by the strongest letters, trigrams and words that favour `top` over the runner-up; empty for "unknown". */
  evidence: EvidenceFeature[];
  letterCount: number;
  wordCount: number;
  /** Short human-readable cautions (too little speech, mixed scripts, unfamiliar letters, few function words). */
  warnings: string[];
}

export type FeatureFamily = Exclude<EvidenceKind, "script">;

/** Below these amounts of speech the result is flagged as unreliable. */
export const MIN_LETTERS = 12;
export const MIN_WORDS = 4;

const FAMILIES: readonly FeatureFamily[] = ["letter", "ngram", "word"];
const NGRAM_SIZE = 3;
const BOUNDARY = "_";
/**
 * Add-k smoothing constant and weight of each feature family's log-likelihood. A character takes part in three
 * overlapping trigrams, hence the trigram weight of 1/3. Five-fold cross-validation over the training snippets,
 * also on truncated and corrupted lines, found accuracy and log-loss flat around these values; they were not
 * fitted to the held-out sentences.
 */
const SMOOTHING = 0.2;
const WEIGHTS: Record<FeatureFamily, number> = { letter: 1, ngram: 1 / NGRAM_SIZE, word: 1 };
/**
 * The confidence constants below were set by hand after looking at truncated held-out sentences and a few
 * sentences in unsupported languages, so results on those are a design check, not an out-of-sample measurement.
 * Letters (words) of speech at which the matching confidence factor reaches 1 - 1/e:
 */
const LETTER_SCALE = 8;
const WORD_SCALE = 2;
const MIXED_SCRIPT_BELOW = 0.8;
/**
 * Names, numbers and addresses say little about the language, and so does text of a language that is not
 * supported. Confidence is therefore scaled down when few of the words are common function words of the top
 * language: from LEXICAL_FLOOR with none up to 1 once LEXICAL_FULL_SUPPORT of the words are.
 */
const LEXICAL_FLOOR = 0.6;
const LEXICAL_FULL_SUPPORT = 0.2;
const FOREIGN_LETTER_MIN_COUNT = 2;
const FOREIGN_LETTER_MIN_SHARE = 0.05;
const EVIDENCE_PER_FAMILY = 3;
const MAX_ALTERNATIVES = 3;

type KnownScript = LanguageInfo["script"];
type LetterScript = KnownScript | "other";

const SCRIPTS: readonly KnownScript[] = ["latin", "cyrillic", "arabic"];
const LETTER_SCRIPTS: readonly LetterScript[] = [...SCRIPTS, "other"];

const SCRIPT_LETTER: Record<KnownScript, RegExp> = {
  latin: /\p{Script=Latin}/u,
  cyrillic: /\p{Script=Cyrillic}/u,
  arabic: /\p{Script=Arabic}/u
};

const SCRIPT_WORD: Record<LetterScript, RegExp> = {
  latin: /\p{Script=Latin}+(?:'\p{Script=Latin}+)*/gu,
  cyrillic: /\p{Script=Cyrillic}+(?:'\p{Script=Cyrillic}+)*/gu,
  arabic: /\p{Script=Arabic}+/gu,
  other: /\p{L}+/gu
};

const SCRIPT_LABEL: Record<KnownScript, string> = { latin: "Latin", cyrillic: "Cyrillic", arabic: "Arabic" };

const ANY_LETTER = /\p{L}/u;
const APOSTROPHES = /[’‘ʼ`´]/g;
/** Arabic vowel marks, superscript alef and tatweel, which ASR output and typed text use inconsistently. */
const ARABIC_MARKS = /[\u064B-\u0652\u0670\u0640]/g;

interface Features {
  letter: Map<string, number>;
  ngram: Map<string, number>;
  word: Map<string, number>;
}

interface FamilyTable {
  readonly weight: number;
  /** log P(feature | language) for every candidate language, in the order of `ScriptModel.languages`. */
  readonly table: ReadonlyMap<string, readonly number[]>;
}

interface ScriptModel {
  readonly languages: readonly LangCode[];
  /** Function words of every language of the script, the vocabulary of the word feature family. */
  readonly lexicon: ReadonlySet<string>;
  readonly lexiconOf: ReadonlyMap<LangCode, ReadonlySet<string>>;
  readonly families: Record<FeatureFamily, FamilyTable>;
}

/** What is known about a text before any language is considered. */
interface TextProfile {
  script: DetectedScript;
  /** Letters of all scripts and of the dominant script. */
  letters: number;
  scriptLetters: number;
  words: string[];
  needsMoreSpeech: boolean;
  /** Confidence factor from the amount of speech and the share of the dominant script. */
  reliability: number;
  warnings: string[];
}

const bump = (counts: Map<string, number>, key: string, by = 1): void => {
  counts.set(key, (counts.get(key) ?? 0) + by);
};

const emptyFeatures = (): Features => ({ letter: new Map(), ngram: new Map(), word: new Map() });

const zeroProbabilities = (): Record<LangCode, number> => ({ fi: 0, sv: 0, en: 0, ru: 0, uk: 0, ar: 0, sme: 0 });

const uniformProbabilities = (): Record<LangCode, number> => {
  const share = 1 / languageList.length;
  return { fi: share, sv: share, en: share, ru: share, uk: share, ar: share, sme: share };
};

const normalise = (text: string): string =>
  text.normalize("NFC").replace(APOSTROPHES, "'").replace(ARABIC_MARKS, "").toLowerCase();

const wordsOf = (text: string, script: LetterScript): string[] => text.match(SCRIPT_WORD[script]) ?? [];

const extractFeatures = (words: readonly string[], lexicon: ReadonlySet<string>): Features => {
  const features = emptyFeatures();
  for (const word of words) {
    for (const letter of word) bump(features.letter, letter);
    const padded = `${BOUNDARY}${word}${BOUNDARY}`;
    for (let start = 0; start + NGRAM_SIZE <= padded.length; start += 1) {
      bump(features.ngram, padded.slice(start, start + NGRAM_SIZE));
    }
    if (lexicon.has(word)) bump(features.word, word);
  }
  return features;
};

const buildTable = (counts: readonly ReadonlyMap<string, number>[], smoothing: number): Map<string, number[]> => {
  const vocabulary = new Set(counts.flatMap((languageCounts) => [...languageCounts.keys()]));
  const totals = counts.map((languageCounts) => [...languageCounts.values()].reduce((sum, value) => sum + value, 0));
  const table = new Map<string, number[]>();
  for (const feature of vocabulary) {
    table.set(feature, counts.map((languageCounts, index) =>
      Math.log(((languageCounts.get(feature) ?? 0) + smoothing) / (totals[index] + smoothing * vocabulary.size))));
  }
  return table;
};

const buildModel = (
  script: KnownScript,
  trained: readonly TrainedLanguage[],
  training: Readonly<Record<TrainedLanguage, readonly string[]>>
): ScriptModel => {
  const lexicon = new Set(trained.flatMap((language) => functionWords[language]));
  const perLanguage = trained.map((language) => {
    const total = emptyFeatures();
    for (const line of training[language]) {
      const features = extractFeatures(wordsOf(normalise(line), script), lexicon);
      for (const family of FAMILIES) features[family].forEach((count, key) => bump(total[family], key, count));
    }
    for (const word of functionWords[language]) bump(total.word, word);
    return total;
  });
  const familyTable = (family: FeatureFamily): FamilyTable => ({
    weight: WEIGHTS[family],
    table: buildTable(perLanguage.map((features) => features[family]), SMOOTHING)
  });
  return {
    languages: trained,
    lexicon,
    lexiconOf: new Map(trained.map((language) => [language, new Set(functionWords[language])])),
    families: { letter: familyTable("letter"), ngram: familyTable("ngram"), word: familyTable("word") }
  };
};

const scoreFeatures = (model: ScriptModel, features: Features): number[] => {
  const scores = model.languages.map(() => 0);
  for (const family of FAMILIES) {
    const { table, weight } = model.families[family];
    for (const [feature, count] of features[family]) {
      const logProbabilities = table.get(feature);
      if (logProbabilities) logProbabilities.forEach((value, index) => { scores[index] += weight * count * value; });
    }
  }
  return scores;
};

const softmax = (scores: readonly number[]): number[] => {
  const highest = Math.max(...scores);
  const exponentials = scores.map((score) => Math.exp(score - highest));
  const total = exponentials.reduce((sum, value) => sum + value, 0);
  return exponentials.map((value) => value / total);
};

const explain = (model: ScriptModel, features: Features, top: number, rival: number): EvidenceFeature[] =>
  FAMILIES.flatMap((family) => {
    const { table, weight } = model.families[family];
    const supporting: EvidenceFeature[] = [];
    for (const [feature, count] of features[family]) {
      const logProbabilities = table.get(feature);
      if (!logProbabilities) continue;
      const contribution = weight * count * (logProbabilities[top] - logProbabilities[rival]);
      if (contribution > 0) supporting.push({ kind: family, feature, count, weight: contribution });
    }
    return supporting.sort((a, b) => b.weight - a.weight).slice(0, EVIDENCE_PER_FAMILY);
  }).sort((a, b) => b.weight - a.weight);

const countLetters = (text: string): Record<LetterScript, number> => {
  const counts: Record<LetterScript, number> = { latin: 0, cyrillic: 0, arabic: 0, other: 0 };
  for (const character of text) {
    if (!ANY_LETTER.test(character)) continue;
    counts[SCRIPTS.find((script) => SCRIPT_LETTER[script].test(character)) ?? "other"] += 1;
  }
  return counts;
};

/**
 * Confidence factor for the amount of speech, saturating near 1 once a sentence of normal length has been heard.
 * Scripts without word spaces (Chinese, Thai) are out of scope, so for them only the letter count is judged.
 */
const speechFactor = (letters: number, words: number, wordSpaced: boolean): number =>
  (1 - Math.exp(-letters / LETTER_SCALE)) * (wordSpaced ? 1 - Math.exp(-words / WORD_SCALE) : 1);

const lexicalFactor = (support: number): number =>
  LEXICAL_FLOOR + (1 - LEXICAL_FLOOR) * Math.min(1, support / LEXICAL_FULL_SUPPORT);

const profileText = (text: string): TextProfile => {
  const normalised = normalise(text);
  const counts = countLetters(normalised);
  const letters = LETTER_SCRIPTS.reduce((sum, script) => sum + counts[script], 0);
  const dominant = LETTER_SCRIPTS.reduce((best, script) => (counts[script] > counts[best] ? script : best));
  const words = wordsOf(normalised, dominant);
  const wordSpaced = dominant !== "other";
  const share = letters === 0 ? 0 : counts[dominant] / letters;
  const needsMoreSpeech = letters < MIN_LETTERS || (wordSpaced && words.length < MIN_WORDS);
  const warnings: string[] = [];
  if (needsMoreSpeech) {
    warnings.push(wordSpaced
      ? `Too little speech to be reliable: ${letters} letters in ${words.length} ${words.length === 1 ? "word" : "words"}.`
      : `Too little speech to be reliable: ${letters} letters.`);
  }
  if (letters > 0 && wordSpaced && share < MIXED_SCRIPT_BELOW) {
    warnings.push(`Mixed scripts: only ${Math.round(share * 100)}% of the letters are ${SCRIPT_LABEL[dominant]}.`);
  }
  return {
    script: letters === 0 ? "none" : dominant,
    letters,
    scriptLetters: counts[dominant],
    words,
    needsMoreSpeech,
    reliability: speechFactor(letters, words.length, wordSpaced) * share,
    warnings
  };
};

const unknownResult = (profile: TextProfile, reason: string): LanguageIdResult => ({
  top: "unknown",
  probabilities: uniformProbabilities(),
  confidence: profile.reliability,
  margin: 0,
  alternatives: [],
  script: profile.script,
  supportedByAzure: false,
  needsMoreSpeech: profile.needsMoreSpeech,
  evidence: [],
  letterCount: profile.letters,
  wordCount: profile.words.length,
  warnings: [...profile.warnings, reason]
});

/** Distinct letters that no supported language uses, when there are enough of them to rule the languages out. */
const unfamiliarLetters = (profile: TextProfile, script: KnownScript): string[] => {
  const found = [...profile.words.join("")].filter((letter) => foreignLetters[script].includes(letter));
  const conclusive = found.length >= FOREIGN_LETTER_MIN_COUNT && found.length / profile.scriptLetters >= FOREIGN_LETTER_MIN_SHARE;
  return conclusive ? [...new Set(found)] : [];
};

const classify = (profile: TextProfile, script: KnownScript, model: ScriptModel | undefined): LanguageIdResult => {
  const candidates = model?.languages
    ?? languageList.filter((language) => language.script === script).map((language) => language.code);
  const features = extractFeatures(profile.words, model?.lexicon ?? new Set());
  const posterior = model ? softmax(scoreFeatures(model, features)) : [1];
  const ranked = candidates
    .map((lang, index) => ({ lang, probability: posterior[index] }))
    .sort((a, b) => b.probability - a.probability);
  const probabilities = zeroProbabilities();
  for (const { lang, probability } of ranked) probabilities[lang] = probability;

  const [best, runnerUp] = ranked;
  const warnings = [...profile.warnings];
  const ownWords = model?.lexiconOf.get(best.lang);
  const hits = ownWords ? profile.words.filter((word) => ownWords.has(word)).length : 0;
  const support = profile.words.length === 0 ? 0 : hits / profile.words.length;
  if (ownWords && support < LEXICAL_FULL_SUPPORT / 2) {
    warnings.push(`Few common ${languages[best.lang].englishName} function words (${hits} of ${profile.words.length} words).`);
  }
  const evidence: EvidenceFeature[] = [{
    kind: "script", feature: SCRIPT_LABEL[script], count: profile.scriptLetters,
    weight: Math.log(languageList.length / candidates.length)
  }];
  if (model && runnerUp) {
    evidence.push(...explain(model, features, candidates.indexOf(best.lang), candidates.indexOf(runnerUp.lang)));
  }

  return {
    top: best.lang,
    probabilities,
    confidence: best.probability * profile.reliability * (ownWords ? lexicalFactor(support) : 1),
    margin: best.probability - (runnerUp?.probability ?? 0),
    alternatives: ranked.filter((entry) => entry.probability > 0).slice(0, MAX_ALTERNATIVES),
    script,
    supportedByAzure: isAzureSupported(best.lang),
    needsMoreSpeech: profile.needsMoreSpeech,
    evidence,
    letterCount: profile.letters,
    wordCount: profile.words.length,
    warnings
  };
};

/**
 * Builds an identifier from the given training snippets. The default `identifyLanguage` uses the embedded
 * snippets; other training sets are for experiments and tests.
 */
export const createLanguageIdentifier = (
  training: Readonly<Record<TrainedLanguage, readonly string[]>> = trainingText
): ((text: string) => LanguageIdResult) => {
  const models = new Map<KnownScript, ScriptModel>();
  for (const script of SCRIPTS) {
    const trained = languageList
      .filter((language): language is LanguageInfo & { code: TrainedLanguage } =>
        language.script === script && language.code !== "ar")
      .map((language) => language.code);
    if (trained.length > 1) models.set(script, buildModel(script, trained, training));
  }

  return (text) => {
    const profile = profileText(text);
    const { script } = profile;
    if (script === "none") return unknownResult(profile, "No letters were heard.");
    if (script === "other") return unknownResult(profile, "The text is in a script that no supported language uses.");
    const unfamiliar = unfamiliarLetters(profile, script);
    if (unfamiliar.length > 0) return unknownResult(profile, `Letters used by no supported language: ${unfamiliar.join(" ")}.`);
    return classify(profile, script, models.get(script));
  };
};

export const identifyLanguage: (text: string) => LanguageIdResult = createLanguageIdentifier();
