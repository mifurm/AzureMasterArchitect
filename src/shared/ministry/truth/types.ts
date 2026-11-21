import type { LangCode } from "../core/languages.js";

/** Languages the synthetic corpus covers. Northern Sámi has no speech recogniser, so it has no corpus. */
export type CorpusLang = Exclude<LangCode, "sme">;

export const corpusLanguages: readonly CorpusLang[] = ["fi", "sv", "en", "ru", "uk", "ar"];

/** Build a record with one entry per corpus language. */
export const perLanguage = <T>(build: (lang: CorpusLang) => T): Record<CorpusLang, T> =>
  Object.fromEntries(corpusLanguages.map((lang) => [lang, build(lang)])) as Record<CorpusLang, T>;

export type EntityKind = "incident" | "address" | "phone" | "age";

export const entityKinds: readonly EntityKind[] = ["incident", "address", "phone", "age"];

/** Build a record with one entry per entity kind. */
export const perKind = <T>(build: (kind: EntityKind) => T): Record<EntityKind, T> =>
  Object.fromEntries(entityKinds.map((kind) => [kind, build(kind)])) as Record<EntityKind, T>;

export type IncidentClass =
  | "chest-pain"
  | "unconscious"
  | "not-breathing"
  | "fire"
  | "severe-bleeding"
  | "fall"
  | "traffic-accident";

export const incidentClasses: readonly IncidentClass[] = [
  "chest-pain", "unconscious", "not-breathing", "fire", "severe-bleeding", "fall", "traffic-accident"
];

export const incidentLabels: Record<IncidentClass, string> = {
  "chest-pain": "Chest pain",
  unconscious: "Unconscious",
  "not-breathing": "Not breathing",
  fire: "Fire",
  "severe-bleeding": "Severe bleeding",
  fall: "Fall",
  "traffic-accident": "Traffic accident"
};

export const entityKindLabels: Record<EntityKind, string> = {
  incident: "Incident",
  address: "Address",
  phone: "Phone number",
  age: "Patient age"
};

/** A critical fact the caller really said. */
export interface TruthEntity {
  kind: EntityKind;
  /** Normalised value (see normalise.ts). */
  value: string;
  /** Exact substring of the utterance reference that carries the fact. */
  span: string;
}

/** A fact the pipeline pulled out of a transcript. */
export interface ExtractedEntity {
  kind: EntityKind;
  /** Normalised value, comparable with `TruthEntity.value`. */
  value: string;
  /** Substring of the transcript that carries the fact. */
  span: string;
  /** Character offsets of `span` in the transcript. */
  start: number;
  end: number;
  /** False when a cheap format check fails (impossible phone number, address without municipality). */
  plausible: boolean;
  issue?: string;
}

/**
 * One word of a transcript. The transcript text is the tokens joined by single spaces, which is
 * also how word-level output of a real recogniser is expected to be adapted.
 */
export interface ChannelToken {
  text: string;
  /** Recogniser confidence in [0, 1]. */
  confidence: number;
  /** True when the (simulated) channel altered this word. Ground truth, not visible to the pipeline. */
  corrupted: boolean;
  /** Index of the reference word this token derives from; -1 for hallucinated or cross-talk words. */
  refIndex: number;
  /** Per-digit confidence for tokens made of digits (recognisers score spoken digits one by one). */
  digitConfidence?: readonly number[];
}
