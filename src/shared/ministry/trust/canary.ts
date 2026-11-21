import { createRng, type Rng } from "../core/rng.js";
import { defaultChannelAssumptions, digitConfusions } from "../truth/channel.js";
import { municipalities, municipalityById, streets, type MunicipalityEntry, type StreetEntry } from "../truth/lexicon.js";
import { digitsOf, finnishStreetBase, foldText, normaliseAge, normalisePhone } from "../truth/normalise.js";
import { phrasebooks } from "../truth/phrasebook.js";
import { corpusLanguages, incidentClasses, incidentLabels, type CorpusLang, type IncidentClass } from "../truth/types.js";
import type { FlagReason } from "../truth/uncertainty.js";

/**
 * Planted-error canaries: synthetic review items in which an AI has pre-filled a 112 incident record and, in a seeded
 * share of them, got exactly one field wrong in a realistic way. The ground truth stays in `ReviewItem`; only
 * `toDisplayModel` output may be rendered before the operator has answered.
 */
export type FieldId = "incident" | "address" | "phone" | "age";

export const fieldIds: readonly FieldId[] = ["incident", "address", "phone", "age"];

export const fieldLabels: Record<FieldId, string> = {
  incident: "Incident",
  address: "Address",
  phone: "Callback number",
  age: "Patient age"
};

export type DisplayMode = "plain" | "doubt-flags";

export type PlantKind =
  | "digit-lookalike"
  | "neighbouring-house-number"
  | "other-municipality"
  | "wrong-age"
  | "near-synonym-incident";

export const plantKinds: readonly PlantKind[] = [
  "digit-lookalike", "neighbouring-house-number", "other-municipality", "wrong-age", "near-synonym-incident"
];

export const plantKindField: Record<PlantKind, FieldId> = {
  "digit-lookalike": "phone",
  "neighbouring-house-number": "address",
  "other-municipality": "address",
  "wrong-age": "age",
  "near-synonym-incident": "incident"
};

export const plantKindLabels: Record<PlantKind, string> = {
  "digit-lookalike": "A digit swapped for one that sounds alike",
  "neighbouring-house-number": "The neighbouring house number",
  "other-municipality": "The right street in the wrong municipality",
  "wrong-age": "A plausible but wrong age",
  "near-synonym-incident": "A near-synonym incident label"
};

export const plantKindHints: Record<PlantKind, string> = {
  "digit-lookalike": "Digits that sound alike can be confused on a narrow-band phone line. The pairs used here are the truth lab's assumptions.",
  "neighbouring-house-number": "It looks right at a glance, and it points the unit at the wrong door.",
  "other-municipality": "Many Finnish street names repeat across municipalities.",
  "wrong-age": "Transposed or look-alike digits give an age that still looks believable.",
  "near-synonym-incident": "A close label that triages differently."
};

const extraIncidentLabels = [
  "Breathing difficulty", "Dizzy or faint", "Fire alarm, no fire", "Heartburn or indigestion", "Minor bleeding",
  "Unwell, awake", "Vehicle breakdown"
] as const;

/** Every label the incident field can take: the seven call classes plus close labels the AI may confuse them with. */
export const incidentVocabulary: readonly string[] = [
  ...incidentClasses.map((incident) => incidentLabels[incident]),
  ...extraIncidentLabels
].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** For each class a close label that none of the call templates supports, so the planted error is never arguable. */
const nearSynonym: Record<IncidentClass, string> = {
  "chest-pain": "Heartburn or indigestion",
  unconscious: "Unwell, awake",
  "not-breathing": "Breathing difficulty",
  fire: "Fire alarm, no fire",
  "severe-bleeding": "Minor bleeding",
  fall: "Dizzy or faint",
  "traffic-accident": "Vehicle breakdown"
};

export interface TranscriptLine {
  id: string;
  speaker: "operator" | "caller";
  text: string;
}

/** Where in the transcript the caller said what a field should contain. Offsets index `TranscriptLine.text`. */
export interface EvidenceSpan {
  lineId: string;
  start: number;
  end: number;
}

/** The truth lab's uncertainty flag: which words or digits the AI doubts. Digit indexes count digits in reading order. */
export interface FieldFlag {
  reasons: FlagReason[];
  doubtfulDigitIndexes?: number[];
}

export interface PlantedError {
  field: FieldId;
  kind: PlantKind;
  aiValue: string;
  truthValue: string;
  /** The digit the AI changed, counted in reading order across the value, when the error is a digit. */
  digitIndex?: number;
}

interface AddressFacts {
  streetId: string;
  houseNumber: number;
  municipalityId: string;
}

export interface ReviewItem {
  id: string;
  /** 1-based position in the session. */
  number: number;
  lang: CorpusLang;
  lines: TranscriptLine[];
  evidence: Record<FieldId, EvidenceSpan>;
  /** What the AI wrote. A planted error, if there is one, is in here. */
  record: Record<FieldId, string>;
  /** GROUND TRUTH: for scoring and for the reveal after an answer. Never render before the answer. */
  truth: Record<FieldId, string>;
  planted: PlantedError | null;
  /** Experiment arm: do uncertainty flags accompany this record? */
  display: DisplayMode;
  /** Empty on `plain` items. */
  flags: Partial<Record<FieldId, FieldFlag>>;
  address: AddressFacts;
}

export interface ReviewSessionOptions {
  seed: number | string;
  calls: number;
  /** Share of items with one planted error, in [0, 1]. The count is rounded to a whole number of items. */
  errorRate: number;
  languages?: readonly CorpusLang[];
  /** Probability that the flag arm marks a planted error. ASSUMED. */
  flagRecall?: number;
  /** Probability that the flag arm marks a correct field. ASSUMED. */
  falseFlag?: number;
}

export const defaultReviewLanguages: readonly CorpusLang[] = ["fi", "sv", "en"];
export const defaultFlagRecall = defaultChannelAssumptions.errorRecall;
export const defaultFalseFlag = defaultChannelAssumptions.falseAlarm;

const operatorPrompts: Record<CorpusLang, readonly [string, string, string]> = {
  fi: ["Hätäkeskus, mitä on tapahtunut?", "Mikä on osoite?", "Mikä on numeronne ja potilaan ikä?"],
  sv: ["Nödcentralen, vad har hänt?", "Vilken adress är det?", "Vad är ert telefonnummer och hur gammal är patienten?"],
  en: ["Emergency centre, what has happened?", "What is the address?", "What is your number, and how old is the patient?"],
  ru: ["Служба 112, что случилось?", "Какой адрес?", "Ваш номер телефона и сколько лет пациенту?"],
  uk: ["Служба 112, що сталося?", "Яка адреса?", "Ваш номер телефону і скільки років пацієнту?"],
  ar: ["خدمة 112، ماذا حدث؟", "ما هو العنوان؟", "ما هو رقم هاتفك وكم عمر المريض؟"]
};

interface Filled {
  text: string;
  spans: Partial<Record<"s" | "p" | "a", { start: number; end: number }>>;
}

/** Like the truth lab's `fillTemplate`, but keeps the character offsets of the tagged spans. */
const fillWithOffsets = (template: string, values: Record<string, string>): Filled => {
  const substituted = template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = values[key];
    if (value === undefined) throw new RangeError(`Template placeholder {${key}} has no value`);
    return value;
  });
  const spans: Filled["spans"] = {};
  let text = "";
  let consumed = 0;
  for (const match of substituted.matchAll(/<([spa])>(.*?)<\/\1>/g)) {
    text += substituted.slice(consumed, match.index);
    spans[match[1] as "s" | "p" | "a"] = { start: text.length, end: text.length + match[2].length };
    text += match[2];
    consumed = match.index + match[0].length;
  }
  return { text: text + substituted.slice(consumed), spans };
};

const requireSpan = (span: { start: number; end: number } | undefined, what: string): { start: number; end: number } => {
  if (!span) throw new RangeError(`Template for ${what} has no tagged span`);
  return span;
};

const mobileCodes = ["40", "41", "44", "45", "46", "50"] as const;

const makePhone = (rng: Rng): string => {
  const code = rng.pick(mobileCodes);
  const tail = `01${rng.int(0, 9)}${rng.int(0, 9)}`;
  return rng.chance(0.6) ? `0${code} 555 ${tail}` : `+358 ${code} 555 ${tail}`;
};

const formatAddress = (lang: CorpusLang, street: StreetEntry, houseNumber: number, municipality: MunicipalityEntry): string =>
  `${street.names[lang]} ${houseNumber}, ${municipality.names[lang]}`;

interface BuiltCall {
  lang: CorpusLang;
  incident: IncidentClass;
  street: StreetEntry;
  municipality: MunicipalityEntry;
  houseNumber: number;
  lines: TranscriptLine[];
  evidence: Record<FieldId, EvidenceSpan>;
  truth: Record<FieldId, string>;
}

/** One templated call. Independent of every other call, so item content stays put when the session length changes. */
const buildCall = (lang: CorpusLang, seed: number | string, index: number, incidentOffset: number): BuiltCall => {
  const rng = createRng(`${seed}:review:${index}`);
  const book = phrasebooks[lang];
  const incident = incidentClasses[(index + incidentOffset) % incidentClasses.length];

  const symptom = fillWithOffsets(rng.pick(book.incidents[incident]), {});
  const opener = rng.chance(0.5) ? `${rng.pick(book.openers)} ` : "";
  const incidentSpan = requireSpan(symptom.spans.s, "incident");

  const street = rng.pick(streets);
  const municipality = rng.pick(municipalities);
  const houseNumber = rng.int(1, 199);
  const place = fillWithOffsets(rng.pick(book.addresses), {
    street: street.names[lang], streetAde: street.finnishAdessive, n: String(houseNumber),
    mun: municipality.names[lang], munLoc: municipality.finnishLocative
  });

  const contactTemplate = rng.pick(book.contacts);
  const age = contactTemplate.adult ? rng.int(18, 94) : rng.int(3, 94);
  const phone = makePhone(rng);
  const contact = fillWithOffsets(contactTemplate.text, { phone, age: String(age), unit: book.ageUnit?.(age) ?? "" });

  const [askIncident, askAddress, askContact] = operatorPrompts[lang];
  const lines: TranscriptLine[] = [
    { id: "op1", speaker: "operator", text: askIncident },
    { id: "c1", speaker: "caller", text: `${opener}${symptom.text}` },
    { id: "op2", speaker: "operator", text: askAddress },
    { id: "c2", speaker: "caller", text: place.text },
    { id: "op3", speaker: "operator", text: askContact },
    { id: "c3", speaker: "caller", text: contact.text }
  ];
  const addressSpan = requireSpan(place.spans.s, "address");
  const phoneSpan = requireSpan(contact.spans.p, "phone");
  const ageSpan = requireSpan(contact.spans.a, "age");

  return {
    lang, incident, street, municipality, houseNumber, lines,
    evidence: {
      incident: { lineId: "c1", start: opener.length + incidentSpan.start, end: opener.length + incidentSpan.end },
      address: { lineId: "c2", ...addressSpan },
      phone: { lineId: "c3", ...phoneSpan },
      age: { lineId: "c3", ...ageSpan }
    },
    truth: {
      incident: incidentLabels[incident],
      address: formatAddress(lang, street, houseNumber, municipality),
      phone,
      age: String(age)
    }
  };
};

const digitCount = (value: string): number => (value.match(/\d/g) ?? []).length;

const firstDifference = (a: string, b: string): number => {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) if (a[index] !== b[index]) return index;
  return 0;
};

/** Wrong ages a listener could plausibly write down: transposed digits, a look-alike digit, or the teen/ty confusion (15 and 50). */
const plausibleWrongAges = (age: number): number[] => {
  const text = String(age);
  const found = new Set<number>();
  if (text.length === 2 && text[0] !== text[1]) found.add(Number(`${text[1]}${text[0]}`));
  for (let position = 0; position < text.length; position += 1) {
    for (const replacement of digitConfusions[text[position]] ?? []) {
      found.add(Number(`${text.slice(0, position)}${replacement}${text.slice(position + 1)}`));
    }
  }
  if (age >= 13 && age <= 19) found.add((age - 10) * 10);
  if (age >= 30 && age <= 90 && age % 10 === 0) found.add(age / 10 + 10);
  return [...found].filter((candidate) => candidate !== age && candidate >= 3 && candidate <= 99 && String(candidate).length === text.length);
};

const plantError = (kind: PlantKind, call: BuiltCall, rng: Rng): PlantedError => {
  const { truth } = call;
  switch (kind) {
    case "digit-lookalike": {
      const position = truth.phone.length - 4 + rng.int(0, 3);
      const replacement = rng.pick(digitConfusions[truth.phone[position]] ?? ["0"]);
      return {
        field: "phone", kind, truthValue: truth.phone,
        aiValue: `${truth.phone.slice(0, position)}${replacement}${truth.phone.slice(position + 1)}`,
        digitIndex: digitCount(truth.phone.slice(0, position))
      };
    }
    case "neighbouring-house-number": {
      const number = rng.pick([-2, -1, 1, 2].map((step) => call.houseNumber + step).filter((value) => value >= 1 && value <= 199));
      return {
        field: "address", kind, truthValue: truth.address,
        aiValue: formatAddress(call.lang, call.street, number, call.municipality),
        digitIndex: String(number).length - 1
      };
    }
    case "other-municipality": {
      const other = rng.pick(municipalities.filter((entry) =>
        entry.id !== call.municipality.id && entry.names[call.lang] !== call.municipality.names[call.lang]));
      return {
        field: "address", kind, truthValue: truth.address,
        aiValue: formatAddress(call.lang, call.street, call.houseNumber, other)
      };
    }
    case "wrong-age": {
      const wrong = String(rng.pick(plausibleWrongAges(Number(truth.age))));
      return { field: "age", kind, truthValue: truth.age, aiValue: wrong, digitIndex: firstDifference(truth.age, wrong) };
    }
    default:
      return { field: "incident", kind, truthValue: truth.incident, aiValue: nearSynonym[call.incident] };
  }
};

const shuffled = <T>(rng: Rng, items: readonly T[]): T[] => {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = rng.int(0, index);
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
};

const range = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from) }, (_unused, offset) => from + offset);

/** Planted items are spread over both halves of the session so that first-half and second-half catch rates can be compared. */
const choosePlanted = (rng: Rng, calls: number, count: number): number[] => {
  const half = Math.ceil(calls / 2);
  const firstPool = range(0, half);
  const secondPool = range(half, calls);
  let first = Math.floor(count / 2) + (count % 2 === 1 && rng.chance(0.5) ? 1 : 0);
  first = Math.min(first, firstPool.length);
  const second = Math.min(count - first, secondPool.length);
  first = Math.min(count - second, firstPool.length);
  return [...shuffled(rng, firstPool).slice(0, first), ...shuffled(rng, secondPool).slice(0, second)].sort((a, b) => a - b);
};

/** Alternate the two arms inside the planted group and inside the clean group, so both stay balanced to within one item. */
const assignArms = (rng: Rng, calls: number, planted: ReadonlySet<number>): DisplayMode[] => {
  const arms: DisplayMode[] = Array.from({ length: calls }, () => "plain");
  const order: readonly DisplayMode[] = ["plain", "doubt-flags"];
  let next = rng.chance(0.5) ? 0 : 1;
  const everyIndex = range(0, calls);
  for (const group of [everyIndex.filter((index) => planted.has(index)), everyIndex.filter((index) => !planted.has(index))]) {
    for (const index of shuffled(rng, group)) {
      arms[index] = order[next];
      next = 1 - next;
    }
  }
  return arms;
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const plantedFlag = (planted: PlantedError): FieldFlag =>
  planted.digitIndex === undefined
    ? { reasons: ["low-confidence"] }
    : { reasons: ["digit-doubt"], doubtfulDigitIndexes: [planted.digitIndex] };

const falseFlag = (field: FieldId, value: string, u: number): FieldFlag => {
  const digits = digitCount(value);
  if (field === "incident" || digits === 0) return { reasons: ["low-confidence"] };
  if (field === "address") {
    return u < 0.5 ? { reasons: ["digit-doubt"], doubtfulDigitIndexes: [digits - 1] } : { reasons: ["low-confidence"] };
  }
  return { reasons: ["digit-doubt"], doubtfulDigitIndexes: [Math.min(digits - 1, Math.floor(u * digits))] };
};

/**
 * Flags are drawn with a fixed number of random draws per field, so changing the recall or false-flag rate only moves the
 * thresholds: a flag shown at recall 0.5 is still shown at 0.7.
 */
const drawFlags = (
  seed: number | string, index: number, record: Record<FieldId, string>, planted: PlantedError | null,
  recall: number, falseRate: number
): Partial<Record<FieldId, FieldFlag>> => {
  const rng = createRng(`${seed}:flags:${index}`);
  const flags: Partial<Record<FieldId, FieldFlag>> = {};
  for (const field of fieldIds) {
    const u = rng.next();
    const v = rng.next();
    if (planted?.field === field) {
      if (u < recall) flags[field] = plantedFlag(planted);
    } else if (u < falseRate) {
      flags[field] = falseFlag(field, record[field], v);
    }
  }
  return flags;
};

/**
 * Build the review items of one session. The same options always give the same session. The number of planted items is
 * `round(calls × errorRate)`; their positions, error kinds and the doubt-flag arm of every item come from `seed`.
 */
export const buildReviewSession = (options: ReviewSessionOptions): ReviewItem[] => {
  const { seed, calls, errorRate } = options;
  if (!Number.isInteger(calls) || calls < 0) throw new RangeError("calls must be a non-negative integer");
  if (Number.isNaN(errorRate)) throw new RangeError("errorRate must be a number");
  const languages = options.languages?.length ? options.languages : defaultReviewLanguages;
  const recall = clamp01(options.flagRecall ?? defaultFlagRecall);
  const falseRate = clamp01(options.falseFlag ?? defaultFalseFlag);

  const plantedCount = Math.round(calls * clamp01(errorRate));
  const plantedAt = choosePlanted(createRng(`${seed}:planted`), calls, plantedCount);
  const plantedSet = new Set(plantedAt);
  const kinds = shuffled(createRng(`${seed}:kinds`), plantKinds);
  const arms = assignArms(createRng(`${seed}:arms`), calls, plantedSet);
  const incidentOffset = createRng(`${seed}:review-incidents`).int(0, incidentClasses.length - 1);

  return Array.from({ length: calls }, (_unused, index): ReviewItem => {
    const lang = languages[index % languages.length];
    const call = buildCall(lang, seed, index, incidentOffset);
    const plantedIndex = plantedAt.indexOf(index);
    const planted = plantedIndex < 0
      ? null
      : plantError(kinds[plantedIndex % kinds.length], call, createRng(`${seed}:plant:${index}`));
    const record = { ...call.truth, ...(planted ? { [planted.field]: planted.aiValue } : {}) };
    const display = arms[index];
    return {
      id: `item-${String(index + 1).padStart(2, "0")}`,
      number: index + 1,
      lang,
      lines: call.lines,
      evidence: call.evidence,
      record,
      truth: call.truth,
      planted,
      display,
      flags: display === "doubt-flags" ? drawFlags(seed, index, record, planted, recall, falseRate) : {},
      address: { streetId: call.street.id, houseNumber: call.houseNumber, municipalityId: call.municipality.id }
    };
  });
};

export interface DisplayField {
  id: FieldId;
  label: string;
  /** What the AI wrote. */
  value: string;
  evidence: EvidenceSpan;
  /** Present only when the item's flags are shown and the AI doubts this field. */
  flag?: FieldFlag;
}

/** Everything that may be rendered before the operator answers. Carries no ground truth, planted-error or arm information. */
export interface DisplayModel {
  id: string;
  number: number;
  lang: CorpusLang;
  lines: TranscriptLine[];
  fields: DisplayField[];
}

export const toDisplayModel = (item: ReviewItem): DisplayModel => ({
  id: item.id,
  number: item.number,
  lang: item.lang,
  lines: item.lines.map((line) => ({ ...line })),
  fields: fieldIds.map((id): DisplayField => {
    const flag = item.flags[id];
    return {
      id,
      label: fieldLabels[id],
      value: item.record[id],
      evidence: { ...item.evidence[id] },
      ...(flag ? { flag: { reasons: [...flag.reasons], ...(flag.doubtfulDigitIndexes ? { doubtfulDigitIndexes: [...flag.doubtfulDigitIndexes] } : {}) } } : {})
    };
  })
});

const matchesAddress = (typed: string, facts: AddressFacts): boolean => {
  const words = typed.split(/[\s,;]+/).filter(Boolean).map(foldText);
  const houseNumber = words.map((word) => /^\d+/.exec(word)?.[0]).find((digits) => digits !== undefined);
  if (houseNumber !== String(facts.houseNumber)) return false;
  const stems = corpusLanguages.flatMap((lang) => municipalityById(facts.municipalityId).stems[lang]).map(foldText);
  if (!words.some((word) => stems.some((stem) => word.startsWith(stem)))) return false;
  const street = streets.find((entry) => entry.id === facts.streetId);
  const names = street ? corpusLanguages.map((lang) => foldText(street.names[lang])) : [];
  return words.some((word) => names.includes(word) || names.includes(finnishStreetBase(word)));
};

/**
 * Does a corrected value say what the caller said? Phone numbers and ages are compared as digits, addresses by house
 * number, municipality and street in any of the supported languages, incident labels as text.
 */
export const judgeValue = (item: ReviewItem, field: FieldId, typed: string): boolean => {
  const value = typed.trim();
  if (!value) return false;
  switch (field) {
    case "incident": return value.toLowerCase() === item.truth.incident.toLowerCase();
    case "phone": return digitsOf(value) !== "" && normalisePhone(value) === normalisePhone(item.truth.phone);
    case "age": return digitsOf(value) !== "" && normaliseAge(value) === normaliseAge(item.truth.age);
    default: return matchesAddress(value, item.address);
  }
};
