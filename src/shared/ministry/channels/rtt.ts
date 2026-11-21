/**
 * Real-time text (RTT) simulation: what the AI can read while a message is still being typed.
 *
 * The typing is SIMULATED: a seeded cadence in characters per second, with variation and pauses. There are no real
 * typists in this lab, and a real 112 text sender types, corrects and pauses in ways this model does not capture.
 * What is MEASURED is the detection: the extractor and the emergency scan run on every growing prefix of the message,
 * and the character at which a fact or an emergency indicator first becomes detectable (and stays detectable) is the
 * same whatever the typing speed. Seconds are that character position times the simulated cadence, so they are MODELLED.
 */
import { createRng, percentile } from "../core/rng.js";
import { extractEntities } from "../truth/extract.js";
import { entityKindLabels, type CorpusLang, type EntityKind } from "../truth/types.js";
import { guessLanguage, scanIndicators } from "./classify.js";

export interface RttExample {
  id: string;
  lang: CorpusLang;
  label: string;
  text: string;
  /** Why the example is in the lab. */
  note: string;
}

/** Synthetic messages with obviously fictional phone numbers. They follow the phrasing the entity extractor was built for. */
export const rttExamples: readonly RttExample[] = [
  {
    id: "fi-not-breathing",
    lang: "fi",
    label: "Finnish · father not breathing",
    text: "Isäni ei hengitä. Osoite on Aurakatu 12, Turku. Numeroni on 040 555 0134. Hän on 72-vuotias.",
    note: "The emergency is in the first words; the address, the number and the age follow."
  },
  {
    id: "sv-not-breathing",
    lang: "sv",
    label: "Swedish · father not breathing",
    text: "Min pappa andas inte. Adressen är Auragatan 12 i Åbo. Mitt nummer är 040 555 0134. Han är 72 år gammal.",
    note: "The same message in Swedish: the AI reads it as it is typed."
  },
  {
    id: "en-not-breathing",
    lang: "en",
    label: "English · father not breathing",
    text: "My father is not breathing. The address is Aurakatu 12, Turku. My number is 040 555 0134. He is 72 years old.",
    note: "The same message in English."
  },
  {
    id: "fi-fire",
    lang: "fi",
    label: "Finnish · house on fire",
    text: "Talo palaa ja ikkunoista tulee savua. Olen osoitteessa Kauppakatu 5, Kuopio. Soittakaa numeroon 040 555 0112.",
    note: "An incident and an address that arrive in separate sentences."
  },
  {
    id: "ru-not-breathing",
    lang: "ru",
    label: "Russian · father not breathing",
    text: "Мой отец не дышит. Мы находимся на улице Ауракату, дом 12, в Турку. Номер телефона 040 555 0134. Ему 72 года.",
    note: "A language the interpreter queue serves today."
  },
  {
    id: "fi-pharmacy",
    lang: "fi",
    label: "Finnish · pharmacy question (not urgent)",
    text: "Kysyn vain apteekin aukioloajoista. Missä on lähin apteekki Tampereella?",
    note: "Nothing to detect: the AI correctly finds no emergency and no usable fact. Nothing is hidden when there is nothing to find."
  }
];

// --- Typing -----------------------------------------------------------------------------------------

export interface TypingCadence {
  /** Always "simulated": no real typist is involved. */
  source: "simulated";
  cps: number;
  seed: number | string;
  /** Time in milliseconds at which character i (0-based) has been typed. */
  charAtMs: readonly number[];
  totalMs: number;
}

export const defaultTypingCps = 3.5;

/**
 * A seeded typing cadence. Each key takes a log-normal time around 1 / cps, with extra thinking pauses after some
 * spaces and punctuation. 3.5 characters per second is about 40 words a minute on a phone keyboard: an assumption.
 */
export const simulateTyping = (text: string, options: { cps?: number; seed?: number | string } = {}): TypingCadence => {
  const cps = Math.max(0.5, options.cps ?? defaultTypingCps);
  const seed = options.seed ?? 1;
  const rng = createRng(`rtt:${seed}`);
  const meanGap = 1000 / cps;
  const charAtMs: number[] = [];
  let clock = 0;
  for (let index = 0; index < text.length; index += 1) {
    let gap = rng.lognormal(meanGap, 0.45);
    const previous = index > 0 ? text[index - 1] : "";
    if (previous === " " && rng.chance(0.12)) gap += rng.exponential(350);
    if (/[.,!?]/.test(previous) && rng.chance(0.5)) gap += rng.exponential(600);
    clock += gap;
    charAtMs.push(clock);
  }
  return { source: "simulated", cps, seed, charAtMs, totalMs: clock };
};

/** How many characters of the message have appeared at a given time. */
export const charsTypedAt = (cadence: TypingCadence, ms: number): number => {
  let low = 0;
  let high = cadence.charAtMs.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cadence.charAtMs[middle] <= ms) low = middle + 1;
    else high = middle;
  }
  return low;
};

// --- Detection --------------------------------------------------------------------------------------

export interface Detection {
  kind: "indicator" | "entity";
  entityKind?: EntityKind;
  /** Characters typed when it first became detectable and stayed detectable. */
  chars: number;
  /** Share of the whole message typed by then. MEASURED: independent of typing speed. */
  typedShare: number;
  label: string;
  /** The words that carry it, as typed. */
  value: string;
  /** Where those words are in the finished message, for highlighting. */
  start: number;
  end: number;
  /** False for a fact that fails a cheap format check, for example an address without a municipality. */
  usable: boolean;
}

const corpusLanguage = (text: string, lang?: CorpusLang): CorpusLang => {
  if (lang) return lang;
  const guessed = guessLanguage(text);
  return guessed === "mixed" || guessed === "unknown" ? "fi" : guessed;
};

/**
 * Run the extractor and the emergency scan on every prefix of the message. A fact counts from the first prefix at
 * which it is present with its final value and in every longer prefix, so a half-typed number that later changes is
 * not counted as detected. The result does not depend on any typing speed.
 */
export const detectStream = (text: string, lang?: CorpusLang): Detection[] => {
  const language = corpusLanguage(text, lang);
  const length = text.length;
  const present: Set<string>[] = [];
  for (let size = 1; size <= length; size += 1) {
    const prefix = text.slice(0, size);
    const keys = new Set<string>();
    for (const entity of extractEntities(prefix, language)) keys.add(`entity|${entity.kind}|${entity.value}`);
    for (const indicator of scanIndicators(prefix).indicators) keys.add(`indicator|${indicator.id}|${indicator.start}`);
    present.push(keys);
  }
  if (length === 0) return [];

  const detections: Detection[] = [];
  const earliest = (key: string): number => {
    let size = length;
    while (size > 1 && present[size - 2].has(key)) size -= 1;
    return size;
  };

  for (const entity of extractEntities(text, language)) {
    const chars = earliest(`entity|${entity.kind}|${entity.value}`);
    detections.push({
      kind: "entity", entityKind: entity.kind, chars, typedShare: chars / length,
      label: entityKindLabels[entity.kind], value: entity.span, start: entity.start, end: entity.end, usable: entity.plausible
    });
  }
  for (const indicator of scanIndicators(text).indicators) {
    const chars = earliest(`indicator|${indicator.id}|${indicator.start}`);
    detections.push({
      kind: "indicator", chars, typedShare: chars / length,
      label: indicator.label, value: indicator.text, start: indicator.start, end: indicator.end, usable: true
    });
  }
  return detections.sort((a, b) => a.chars - b.chars);
};

// --- Timeline ---------------------------------------------------------------------------------------

export interface StreamEvent extends Detection {
  /** MODELLED: the detection position times the simulated cadence. */
  atMs: number;
}

export interface StreamResult {
  events: StreamEvent[];
  /** When the last character is typed: what a receiver that waits for the whole message gets. The send time is not added. */
  endOfMessageMs: number;
  /** Earliest emergency indicator, or the incident fact when the extractor finds one first. */
  emergency: StreamEvent | null;
  /** Earliest usable fact of any kind. */
  firstFact: StreamEvent | null;
  /** When the last usable fact has arrived. */
  allFactsMs: number | null;
  /** End of message minus detection time. MODELLED. */
  advantage: { emergencyMs: number | null; firstFactMs: number | null; allFactsMs: number | null };
}

export const buildTimeline = (detections: readonly Detection[], cadence: TypingCadence): StreamResult => {
  const events = detections
    .map((detection): StreamEvent => ({ ...detection, atMs: cadence.charAtMs[Math.max(0, detection.chars - 1)] ?? 0 }))
    .sort((a, b) => a.atMs - b.atMs);
  const endOfMessageMs = cadence.totalMs;
  const emergency = events.find((event) => event.kind === "indicator" || event.entityKind === "incident") ?? null;
  const facts = events.filter((event) => event.kind === "entity" && event.usable);
  const firstFact = facts[0] ?? null;
  const allFactsMs = facts.length > 0 ? Math.max(...facts.map((event) => event.atMs)) : null;
  return {
    events, endOfMessageMs, emergency, firstFact, allFactsMs,
    advantage: {
      emergencyMs: emergency ? endOfMessageMs - emergency.atMs : null,
      firstFactMs: firstFact ? endOfMessageMs - firstFact.atMs : null,
      allFactsMs: allFactsMs === null ? null : endOfMessageMs - allFactsMs
    }
  };
};

/** The events a receiver sees as a message is typed: detections placed on the simulated cadence. */
export const streamExtraction = (text: string, cadence: TypingCadence, lang?: CorpusLang): StreamResult =>
  buildTimeline(detectStream(text, lang), cadence);

export interface Spread {
  p10: number;
  p50: number;
  p90: number;
}

export interface AdvantageSummary {
  runs: number;
  cps: number;
  /** Over simulated typists. All MODELLED. */
  emergencyMs: Spread | null;
  firstFactMs: Spread | null;
  endOfMessageMs: Spread;
}

const spreadOf = (values: readonly number[]): Spread => ({
  p10: percentile(values, 10), p50: percentile(values, 50), p90: percentile(values, 90)
});

/** The same message typed by many simulated typists: the advantage over waiting for the whole message, with its spread. */
export const summariseAdvantage = (
  detections: readonly Detection[], text: string, options: { cps?: number; runs?: number; seed?: number | string } = {}
): AdvantageSummary => {
  const runs = options.runs ?? 100;
  const cps = options.cps ?? defaultTypingCps;
  const results = Array.from({ length: runs }, (_unused, index) =>
    buildTimeline(detections, simulateTyping(text, { cps, seed: `${options.seed ?? 1}:${index}` })));
  const pick = (select: (result: StreamResult) => number | null): Spread | null => {
    const values = results.map(select).filter((value): value is number => value !== null);
    return values.length > 0 ? spreadOf(values) : null;
  };
  return {
    runs, cps,
    emergencyMs: pick((result) => result.advantage.emergencyMs),
    firstFactMs: pick((result) => result.advantage.firstFactMs),
    endOfMessageMs: spreadOf(results.map((result) => result.endOfMessageMs))
  };
};
