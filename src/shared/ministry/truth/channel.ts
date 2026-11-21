import type { Rng } from "../core/rng.js";
import { languages } from "../core/languages.js";
import type { SyntheticUtterance } from "./corpus.js";
import { crossTalkPhrases, hallucinationWords, isFunctionWord } from "./lexicon.js";
import { tokenize, tokenizeWithOffsets, type TextToken } from "./wer.js";
import { perLanguage, type ChannelToken, type CorpusLang } from "./types.js";

export type ChannelId = "studio" | "telephony-8k" | "noisy-street" | "overlap-crying";

export interface ConfidenceModel {
  /** Probability that a word the channel corrupted is given low confidence (so the pipeline can see it). */
  errorRecall: number;
  /** Probability that a correct word is given low confidence anyway. */
  falseAlarm: number;
}

/** Relative frequency of substitutions, deletions and insertions among the errors of ordinary words. */
export interface ErrorMix {
  substitution: number;
  deletion: number;
  insertion: number;
}

export interface ChannelCondition {
  id: ChannelId;
  label: string;
  description: string;
  narrowband: boolean;
  /** ASSUMED word error rate per language, as a fraction. */
  targetWer: Record<CorpusLang, number>;
  /** Digits, names and municipalities are corrupted this many times more often than other words. */
  entityErrorMultiplier: number;
  confidence: ConfidenceModel;
  mix: ErrorMix;
  /** Share of the error budget spent on utterances that are cut off before the end. */
  tailCutShare: number;
  /** Share of the error budget spent on words of a second speaker. */
  crossTalkShare: number;
}

export interface ChannelAssumptions {
  /** Multiplies the studio word error rate of every language. */
  studioScale: number;
  telephonyMultiplier: number;
  noisyMultiplier: number;
  overlapMultiplier: number;
  entityErrorMultiplier: number;
  errorRecall: number;
  falseAlarm: number;
}

/** ASSUMED studio-quality WER per language. Arabic and Ukrainian are assumed harder than Finnish and English. */
export const assumedStudioWer: Record<CorpusLang, number> = {
  en: 0.04, fi: 0.06, sv: 0.06, ru: 0.06, uk: 0.08, ar: 0.09
};

export const defaultChannelAssumptions: ChannelAssumptions = {
  studioScale: 1,
  telephonyMultiplier: 1.8,
  noisyMultiplier: 3,
  overlapMultiplier: 4,
  entityErrorMultiplier: 2,
  errorRecall: 0.7,
  falseAlarm: 0.08
};

export const channelAssumptionsNote =
  "No per-condition word error rate for real 112 audio is published, in Finland or elsewhere. The word error rates, the error mix and the confidence behaviour " +
  "in this channel are ASSUMPTIONS that make the experiment possible; they are to be replaced by measurements of pilot audio run through Azure Speech. " +
  "The only published anchor is qualitative: the 2024 EENA AI project's Finnish pilot with the South West Finland Rescue Department found the low bitrate " +
  "of Virve radio recordings insufficient for AI transcription, noise and overlapping speech reduced accuracy further, and the tool needed further work.";

const scaled = (base: Record<CorpusLang, number>, factor: number): Record<CorpusLang, number> =>
  perLanguage((lang) => base[lang] * factor);

export const buildConditions = (assumptions: ChannelAssumptions = defaultChannelAssumptions): ChannelCondition[] => {
  const studio = scaled(assumedStudioWer, assumptions.studioScale);
  const confidence: ConfidenceModel = { errorRecall: assumptions.errorRecall, falseAlarm: assumptions.falseAlarm };
  const { entityErrorMultiplier } = assumptions;
  return [
    {
      id: "studio", label: "Studio audio",
      description: "Wideband audio in a quiet room with one speaker: a best case that real 112 calls rarely reach.",
      narrowband: false, targetWer: studio, entityErrorMultiplier, confidence,
      mix: { substitution: 0.6, deletion: 0.2, insertion: 0.2 }, tailCutShare: 0.02, crossTalkShare: 0
    },
    {
      id: "telephony-8k", label: "Telephone line (8 kHz)",
      description: "Narrowband mobile or landline audio at 8 kHz sampling: the normal caller line into a 112 centre.",
      narrowband: true, targetWer: scaled(studio, assumptions.telephonyMultiplier), entityErrorMultiplier, confidence,
      mix: { substitution: 0.5, deletion: 0.3, insertion: 0.2 }, tailCutShare: 0.04, crossTalkShare: 0
    },
    {
      id: "noisy-street", label: "Noisy street",
      description: "Telephone audio with traffic, wind or crowd noise behind the caller.",
      narrowband: true, targetWer: scaled(studio, assumptions.noisyMultiplier), entityErrorMultiplier, confidence,
      mix: { substitution: 0.45, deletion: 0.3, insertion: 0.25 }, tailCutShare: 0.06, crossTalkShare: 0
    },
    {
      id: "overlap-crying", label: "Overlap and crying",
      description: "Telephone audio with a second voice talking over the caller, or a crying or panicking caller.",
      narrowband: true, targetWer: scaled(studio, assumptions.overlapMultiplier), entityErrorMultiplier, confidence,
      mix: { substitution: 0.4, deletion: 0.25, insertion: 0.35 }, tailCutShare: 0.05, crossTalkShare: 0.2
    }
  ];
};

export const channelConditions: readonly ChannelCondition[] = buildConditions();

export type ChannelOperationType =
  | "substitution" | "deletion" | "insertion" | "merge" | "split" | "truncation" | "cross-talk";

/** What the channel did to the reference. Ground truth for display and tests; the pipeline never sees it. */
export interface ChannelOperation {
  type: ChannelOperationType;
  /** Reference word the operation applies to (the first one removed, for truncation; -1 for cross-talk). */
  refIndex: number;
  from?: string;
  to?: string;
}

export interface Recognised {
  /** The tokens joined by single spaces. */
  text: string;
  tokens: ChannelToken[];
  /** Ground truth of what the simulated channel did. Real recogniser output has none. */
  operations?: ChannelOperation[];
}

export interface Degraded extends Recognised {
  operations: ChannelOperation[];
  /** Per reference word: true when it carries a fact and received the entity error multiplier. */
  entityWords: boolean[];
}

export interface DegradeOptions {
  /** Substrings of the reference that carry facts. Within them digits and names get the entity multiplier. Without them digits and capitalised names are used. */
  entitySpans?: readonly string[];
}

/** Assumed look-alike pairs for digits heard over narrowband audio; the pilot must replace them with a measured confusion matrix. */
export const digitConfusions: Readonly<Record<string, readonly string[]>> = {
  "0": ["8", "6"], "1": ["7", "4"], "2": ["3", "8"], "3": ["2", "8"], "4": ["1", "9"],
  "5": ["9", "6"], "6": ["5", "0"], "7": ["1", "9"], "8": ["0", "3"], "9": ["5", "4"]
};

const confusionTable = (pairs: readonly (readonly [string, string])[]): ReadonlyMap<string, readonly string[]> => {
  const table = new Map<string, string[]>();
  for (const [a, b] of pairs) {
    table.set(a, [...(table.get(a) ?? []), b]);
    table.set(b, [...(table.get(b) ?? []), a]);
  }
  return table;
};

const letterConfusions = {
  latin: confusionTable([
    ["a", "ä"], ["o", "ö"], ["å", "o"], ["ä", "e"], ["s", "z"], ["b", "p"], ["d", "t"], ["g", "k"],
    ["m", "n"], ["v", "f"], ["i", "e"], ["u", "o"], ["l", "r"], ["c", "k"], ["y", "i"]
  ]),
  cyrillic: confusionTable([
    ["о", "а"], ["е", "и"], ["б", "п"], ["д", "т"], ["г", "к"], ["з", "с"], ["в", "ф"], ["ш", "щ"], ["ж", "ш"],
    ["ы", "и"], ["э", "е"], ["ю", "у"], ["я", "а"], ["н", "м"], ["ч", "ц"], ["і", "и"], ["ї", "і"], ["є", "е"]
  ]),
  arabic: confusionTable([
    ["ع", "ا"], ["ح", "ه"], ["ص", "س"], ["ض", "د"], ["ط", "ت"], ["ق", "ك"], ["ظ", "ز"], ["ذ", "ز"],
    ["غ", "خ"], ["ث", "س"], ["ي", "ى"], ["ة", "ه"], ["أ", "ا"], ["ؤ", "و"]
  ])
} as const;

const endingLetters: Record<"latin" | "cyrillic" | "arabic", readonly string[]> = {
  latin: ["a", "e", "i", "o", "u", "y", "ä", "ö", "n"],
  cyrillic: ["а", "е", "и", "о", "у", "ы", "я", "ю", "й"],
  arabic: ["ا", "ي", "ه", "ة", "و", "ى"]
};

/** Low-confidence words score in [0.20, 0.58), below every default threshold. */
const lowBand = (u: number): number => 0.2 + 0.38 * u;
/** Confident words score close to 1 with an exponential tail down to 0.6. Errors that slip through are "confidently wrong". */
const highBand = (u: number): number => Math.max(0.6, 0.995 - 0.05 * -Math.log(1 - u));

const digitCharacters = /\p{Nd}/gu;
const digitCount = (text: string): number => (text.match(digitCharacters) ?? []).length;
const isNumberWord = (word: string): boolean => /^\+?\p{Nd}+$/u.test(word);
const pickFrom = <T>(items: readonly T[], u: number): T => items[Math.min(items.length - 1, Math.floor(u * items.length))];

/** Teens and tens sound alike in dictated numbers (15/50); a classic number-dictation confusion. */
const teenSwap = (digits: string): string | undefined => {
  if (digits.length !== 2) return undefined;
  const [first, second] = digits;
  if (first === "1" && second >= "3") return `${second}0`;
  if (second === "0" && first >= "3") return `1${first}`;
  return undefined;
};

interface DigitEdit {
  text: string;
  /** Index among the digits that carries the doubt. */
  focus: number;
}

const corruptDigits = (word: string, uPosition: number, uChoice: number): DigitEdit => {
  const plus = word.startsWith("+") ? "+" : "";
  const digits = word.slice(plus.length);
  const swapped = teenSwap(digits);
  if (swapped && uChoice < 0.3) return { text: `${plus}${swapped}`, focus: 0 };
  const position = Math.min(digits.length - 1, Math.floor(uPosition * digits.length));
  const replacement = pickFrom(digitConfusions[digits[position]] ?? ["0"], uChoice);
  return { text: `${plus}${digits.slice(0, position)}${replacement}${digits.slice(position + 1)}`, focus: position };
};

const corruptWord = (word: string, lang: CorpusLang, [style, position, choice]: readonly [number, number, number]): string => {
  const script = languages[lang].script;
  const letters = Array.from(word);
  const otherWord = () => pickFrom(hallucinationWords[lang].filter((candidate) => candidate !== word), choice);
  if (letters.length < 3 || /['’]/.test(word)) return otherWord();
  if (style < 0.55) {
    const table = letterConfusions[script];
    for (let step = 0; step < letters.length; step += 1) {
      const index = (Math.floor(position * letters.length) + step) % letters.length;
      const options = table.get(letters[index]);
      if (options) {
        const copy = [...letters];
        copy[index] = pickFrom(options, choice);
        return copy.join("");
      }
    }
    return letters.slice(0, -1).join("");
  }
  if (style < 0.75) {
    const index = Math.min(letters.length - 1, Math.floor(position * letters.length));
    return [...letters.slice(0, index), ...letters.slice(index + 1)].join("");
  }
  if (style < 0.9) {
    const endings = endingLetters[script];
    const last = letters[letters.length - 1];
    if (choice < 0.4 || !endings.includes(last)) return letters.slice(0, -1).join("");
    return [...letters.slice(0, -1), pickFrom(endings.filter((letter) => letter !== last), position)].join("");
  }
  return otherWord();
};

const sentenceBreak = /[.!?…:;\n]/;

/**
 * Digits and proper nouns are the hard words. Inside the given fact spans these are digits, capitalised names and,
 * for Arabic which has no capitals, any word that is not a function word. Without spans, digits and capitalised
 * mid-sentence words are used (Arabic names cannot be detected that way).
 */
const markEntityWords = (
  reference: string, tokens: readonly TextToken[], lang: CorpusLang, spans?: readonly string[]
): boolean[] => {
  const hasDigit = (token: TextToken) => /\p{Nd}/u.test(token.text);
  if (spans) {
    const ranges = spans.flatMap((span) => {
      const start = reference.indexOf(span);
      return start < 0 ? [] : [[start, start + span.length] as const];
    });
    const caseless = languages[lang].script === "arabic";
    return tokens.map((token) =>
      ranges.some(([from, to]) => token.start >= from && token.end <= to) &&
      (hasDigit(token) || /^\p{Lu}/u.test(reference.slice(token.start, token.end)) || (caseless && !isFunctionWord(token.text, lang))));
  }
  return tokens.map((token, index) => {
    if (hasDigit(token)) return true;
    if (!/^\p{Lu}/u.test(reference.slice(token.start, token.end))) return false;
    const gap = index === 0 ? "." : reference.slice(tokens[index - 1].end, token.start);
    if (!sentenceBreak.test(gap)) return true;
    return /\p{Nd}/u.test(tokens[index + 1]?.text ?? "");
  });
};

interface TokenSpec {
  text: string;
  refIndex: number;
  corrupted: boolean;
  low: boolean;
  uConfidence: number;
  focus?: number;
}

/** Give a word its confidence; number words get one score per digit, as recognisers score spoken digits one by one. */
const makeToken = (spec: TokenSpec, digitDraw: Rng): ChannelToken => {
  const { text, refIndex, corrupted, low, uConfidence, focus } = spec;
  const digits = digitCount(text);
  if (digits === 0) {
    return { text, confidence: low ? lowBand(uConfidence) : highBand(uConfidence), corrupted, refIndex };
  }
  const digitConfidence = Array.from({ length: digits }, () => highBand(digitDraw.next()));
  if (low) digitConfidence[Math.min(digits - 1, focus ?? Math.floor(uConfidence * digits))] = lowBand(uConfidence);
  return { text, confidence: Math.min(...digitConfidence), corrupted, refIndex, digitConfidence };
};

type ErrorType = "substitution" | "deletion" | "insertion" | "merge" | "split";

/** Share of a number word's errors spent on merging with or splitting from its neighbour. */
const mergeWeight = 0.12;
const splitWeight = 0.08;

const chooseError = (mix: ErrorMix, number: boolean, canMerge: boolean, canSplit: boolean, u: number): ErrorType => {
  const scale = number ? 1 - mergeWeight - splitWeight : 1;
  const weights: [ErrorType, number][] = [
    ["substitution", mix.substitution * scale],
    ["deletion", mix.deletion * scale],
    ["insertion", mix.insertion * scale],
    ["merge", number && canMerge ? mergeWeight : 0],
    ["split", number && canSplit ? splitWeight : 0]
  ];
  let threshold = u * weights.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [type, weight] of weights) {
    threshold -= weight;
    if (threshold < 0) return type;
  }
  return "substitution";
};

interface WordInput {
  index: number;
  word: string;
  /** The following reference word when it may be merged into this one. */
  mergeable: string | undefined;
  /** Probability that this word is corrupted. */
  rate: number;
  previousDeleted: boolean;
  lang: CorpusLang;
  condition: ChannelCondition;
  draw: Rng;
}

interface WordOutcome {
  tokens: ChannelToken[];
  operation?: ChannelOperation;
  /** Reference words consumed (2 for a merge). */
  consumed: number;
  deleted: boolean;
}

/** Decide the fate of one reference word. Draws are consumed in a fixed order whatever the outcome. */
const processWord = (input: WordInput): WordOutcome => {
  const { index, word, mergeable, rate, previousDeleted, lang, condition, draw } = input;
  const { confidence, mix } = condition;
  const [uTrigger, uType, uA, uB, uC, uBand, uConfidence, uBand2, uConfidence2] = Array.from({ length: 9 }, () => draw.next());
  const digitDraw = draw.fork("digits");
  const spec = (text: string, refIndex: number, corrupted: boolean, low: boolean, focus?: number, u = uConfidence): TokenSpec =>
    ({ text, refIndex, corrupted, low, uConfidence: u, focus });

  if (uTrigger >= rate) {
    return { tokens: [makeToken(spec(word, index, false, uBand < confidence.falseAlarm), digitDraw)], consumed: 1, deleted: false };
  }

  const number = isNumberWord(word);
  const canSplit = number && digitCount(word) >= 3;
  let type = chooseError(mix, number, mergeable !== undefined, canSplit, uType);
  if (type === "insertion" && previousDeleted) type = "substitution";
  const low = uBand < confidence.errorRecall;

  switch (type) {
    case "deletion":
      return { tokens: [], operation: { type, refIndex: index, from: word }, consumed: 1, deleted: true };
    case "substitution": {
      const edit = number ? corruptDigits(word, uA, uB) : { text: corruptWord(word, lang, [uA, uB, uC]), focus: 0 };
      return {
        tokens: [makeToken(spec(edit.text, index, true, low, edit.focus), digitDraw)],
        operation: { type, refIndex: index, from: word, to: edit.text }, consumed: 1, deleted: false
      };
    }
    case "insertion": {
      const length = 1 + Math.floor(uA * 3);
      const inserted = number
        ? String(Math.floor(uB * 10 ** length)).padStart(length, "0")
        : pickFrom(hallucinationWords[lang], uB);
      return {
        tokens: [
          makeToken(spec(inserted, -1, true, low), digitDraw),
          makeToken(spec(word, index, false, uBand2 < confidence.falseAlarm, undefined, uConfidence2), digitDraw.fork("kept"))
        ],
        operation: { type, refIndex: index, to: inserted }, consumed: 1, deleted: false
      };
    }
    case "merge": {
      const merged = `${word}${mergeable}`;
      return {
        tokens: [makeToken(spec(merged, index, true, low), digitDraw)],
        operation: { type, refIndex: index, from: `${word} ${mergeable}`, to: merged }, consumed: 2, deleted: false
      };
    }
    default: {
      const plus = word.startsWith("+") ? "+" : "";
      const digits = word.slice(plus.length);
      const cutAt = 1 + Math.min(digits.length - 2, Math.floor(uA * (digits.length - 1)));
      const pieces = [`${plus}${digits.slice(0, cutAt)}`, digits.slice(cutAt)];
      return {
        tokens: pieces.map((piece, pieceIndex) =>
          makeToken(spec(piece, pieceIndex === 0 ? index : -1, true, low), digitDraw.fork(`piece${pieceIndex}`))),
        operation: { type, refIndex: index, from: word, to: pieces.join(" ") }, consumed: 1, deleted: false
      };
    }
  }
};

const maxTailCut = 3;
const meanTailCut = (1 + maxTailCut) / 2;
const minWordsToCut = 6;

const meanCrossTalkWords = perLanguage((lang) => {
  const lengths = crossTalkPhrases[lang].map((phrase) => tokenize(phrase).length);
  return lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
});

/**
 * The assumed ASR error channel. Corrupts a reference transcript so that the realised word error rate tracks
 * `condition.targetWer[lang]`: substitutions from confusion sets (digit look-alikes, near-homophone letters and endings),
 * deletions, hallucinated insertions, digit merges and splits ("555 0112" -> "5550112"), tail truncation and, for the
 * overlap condition, cross-talk. Every word also receives a confidence score from `condition.confidence`.
 *
 * The error budget is calibrated per utterance and split between per-word errors, tail truncation and cross-talk so
 * that their expected contributions add up to the target. All randomness of word i comes from its own forked stream,
 * so sweeping the target WER with the same seeds changes the set of errors smoothly (common random numbers)
 * instead of reshuffling it.
 */
export const degrade = (
  reference: string, lang: CorpusLang, condition: ChannelCondition, rng: Rng, options: DegradeOptions = {}
): Degraded => {
  const refTokens = tokenizeWithOffsets(reference);
  const count = refTokens.length;
  const stream = rng.fork(String(rng.next()));
  const entityWords = markEntityWords(reference, refTokens, lang, options.entitySpans);
  const { confidence, entityErrorMultiplier } = condition;
  const target = Math.max(0, condition.targetWer[lang]);

  const entityShare = count > 0 ? entityWords.filter(Boolean).length / count : 0;
  const perWordBudget = target * (1 - condition.tailCutShare - condition.crossTalkShare);
  const ordinaryRate = perWordBudget / (1 + entityShare * (entityErrorMultiplier - 1));
  const entityRate = Math.min(0.95, ordinaryRate * entityErrorMultiplier);

  const operations: ChannelOperation[] = [];
  const tail = stream.fork("tail");
  let kept = count;
  if (count >= minWordsToCut && tail.next() < Math.min(0.5, (condition.tailCutShare * target * count) / meanTailCut)) {
    kept = count - (1 + Math.floor(tail.next() * maxTailCut));
    operations.push({ type: "truncation", refIndex: kept, from: refTokens.slice(kept).map((token) => token.text).join(" ") });
  }

  const tokens: ChannelToken[] = [];
  let previousDeleted = false;
  for (let i = 0; i < kept; i += 1) {
    const next = refTokens[i + 1]?.text;
    const outcome = processWord({
      index: i,
      word: refTokens[i].text,
      mergeable: i + 1 < kept && next !== undefined && /^\p{Nd}+$/u.test(next) ? next : undefined,
      rate: entityWords[i] ? entityRate : ordinaryRate,
      previousDeleted,
      lang,
      condition,
      draw: stream.fork(`w${i}`)
    });
    tokens.push(...outcome.tokens);
    if (outcome.operation) operations.push(outcome.operation);
    previousDeleted = outcome.deleted;
    i += outcome.consumed - 1;
  }

  const crossTalk = stream.fork("cross-talk");
  const crossRate = Math.min(0.6, (condition.crossTalkShare * target * count) / meanCrossTalkWords[lang]);
  if (count > 0 && crossRate > 0 && crossTalk.next() < crossRate) {
    const words = tokenize(pickFrom(crossTalkPhrases[lang], crossTalk.next()));
    const at = Math.floor(crossTalk.next() * (tokens.length + 1));
    const low = crossTalk.next() < confidence.errorRecall;
    const inserted = words.map((text) =>
      makeToken({ text, refIndex: -1, corrupted: true, low, uConfidence: crossTalk.next() }, crossTalk));
    tokens.splice(at, 0, ...inserted);
    operations.push({ type: "cross-talk", refIndex: -1, to: words.join(" ") });
  }

  return { text: tokens.map((token) => token.text).join(" "), tokens, operations, entityWords };
};

export interface RecogniserRequest {
  utterance: SyntheticUtterance;
  lang: CorpusLang;
  condition: ChannelCondition;
  rng: Rng;
}

/**
 * The swap point. The benchmark and the Break-it lab only need a function from an utterance to word-level
 * output with confidences. The assumed channel is the default; a pilot adapter returns real Azure Speech output instead.
 */
export type Recogniser = (request: RecogniserRequest) => Recognised;

export const assumedChannelRecogniser = ({ utterance, lang, condition, rng }: RecogniserRequest): Degraded =>
  degrade(utterance.reference, lang, condition, rng, {
    entitySpans: utterance.entities.filter((entity) => entity.kind !== "incident").map((entity) => entity.span)
  });

export interface RecognisedWord {
  text: string;
  confidence: number;
}

/**
 * Adapt word-level recogniser output (for example Azure Speech `NBest[0].Words`) to the pipeline's token shape.
 * Ground-truth fields are unknown for real output: `corrupted` is false and `refIndex` is -1 until an alignment fills them.
 */
export const adaptRecognisedWords = (words: readonly RecognisedWord[]): Recognised => {
  const tokens = words.flatMap((word) => tokenize(word.text).map((text): ChannelToken => {
    const digits = digitCount(text);
    return {
      text, confidence: word.confidence, corrupted: false, refIndex: -1,
      ...(digits > 0 ? { digitConfidence: Array.from({ length: digits }, () => word.confidence) } : {})
    };
  }));
  return { text: tokens.map((token) => token.text).join(" "), tokens };
};
