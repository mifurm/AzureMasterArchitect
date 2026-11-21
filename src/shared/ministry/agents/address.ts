import type { LangCode } from "../core/languages.js";
import {
  entriesWithSlug, entryLabel, isHouseNumberInRange, municipalities, municipalityById, streetGroups,
  type GazetteerEntry, type Municipality, type StreetGroup
} from "./gazetteer.js";
import { haversineMeters } from "./geo.js";
import { parseSpokenNumber } from "./numberwords.js";
import {
  detectCyrillicScheme, foldLatin, hasCyrillic, keySimilarity, phoneticKey, transliterate, type CyrillicScheme
} from "./translit.js";

/**
 * Address resolver: from a transcript sentence to RANKED CANDIDATES with a score and the reasons for it.
 *
 * It never decides. Every candidate carries `needsHumanConfirmation: true` (a literal type), and the score is a
 * heuristic that is built so that it cannot reach 0.8 unless the caller named a municipality, the street and the
 * municipality matched exactly (after Finnish case endings, Swedish names, transliteration and sound folding) and the
 * house number is inside the synthetic range. When the municipality is missing and the street name is duplicated,
 * every municipality is returned with the SAME score: the resolver does not guess.
 *
 * The score is NOT a calibrated probability. `evaluateResolver` (address-eval.ts) measures how often a confident
 * answer is wrong.
 */

/** The existing safety policy: no dispatch proposal until a human verifies the location. */
export const locationPolicyId = "POL-LOCATION-003";

// --- Tunable constants ------------------------------------------------------------------------------------------

export const resolverSettings = {
  /** Lowest phonetic similarity of a spoken street to a gazetteer name that still produces a candidate. */
  minStreetSimilarity: 0.78,
  /** Ceiling when the caller named the municipality. */
  maxWithMunicipality: 0.95,
  /** Ceiling when no municipality was named: a street name alone is never enough. */
  maxWithoutMunicipality: 0.7,
  /** Ceiling for a street name or a municipality that was matched by sound only (a typo, a partial name). */
  maxInexactStreet: 0.79,
  /** Multiplier when no house number was heard. */
  noHouseNumberFactor: 0.6,
  /** Multiplier when the house number lies outside the synthetic range of the street. */
  outOfRangeFactor: 0.55,
  /** Multiplier for text typed in Cyrillic: the transliteration is a heuristic. */
  cyrillicFactor: 0.95,
  /** Share of the evidence kept when the named municipality has no such street (misheard municipality or incomplete gazetteer). */
  streetElsewhereFactor: 0.35,
  /** A score at or above this is called "confident" in the evaluation. */
  confidentFrom: 0.8,
  /** Similar street names of the same municipality at or above this similarity are listed as confusable. */
  confusableSimilarity: 0.6,
  /** Fuzzy municipality matching. */
  minMunicipalitySimilarity: 0.84
} as const;

export interface ResolveOptions {
  /** Language of the caller when known. Only used to choose the transliteration scheme of Cyrillic text. */
  lang?: LangCode;
  maxCandidates?: number;
  minStreetSimilarity?: number;
}

export interface AddressCandidate {
  entry: GazetteerEntry;
  houseNumber: number | null;
  /** True when the caller named this entry's municipality. */
  municipalityMatched: boolean;
  /** Heuristic score in [0, 1]; not a calibrated probability. */
  confidence: number;
  reasons: string[];
  /** Literal type: nothing in this module can produce a confirmed location. */
  needsHumanConfirmation: true;
  /** "Mannerheimintie 20, Helsinki" */
  label: string;
}

// --- Tokens -----------------------------------------------------------------------------------------------------

interface Token {
  index: number;
  raw: string;
  lower: string;
  cyrillic: boolean;
  /** Transliterated when Cyrillic, otherwise the lower-case token. */
  latin: string;
  key: string;
}

const TOKEN_PATTERN = /[\p{L}\p{M}\p{N}]+(?:['’ʼ][\p{L}\p{M}\p{N}]+)*/gu;

const tokenize = (text: string, scheme: CyrillicScheme | undefined): Token[] =>
  Array.from(text.matchAll(TOKEN_PATTERN), (match, index): Token => {
    const raw = match[0];
    const lower = raw.toLowerCase();
    const cyrillic = hasCyrillic(raw);
    const latin = cyrillic ? transliterate(lower, scheme) : lower;
    return { index, raw, lower, cyrillic, latin, key: phoneticKey(latin) };
  });

const foldWord = (word: string): string => foldLatin(word).replace(/['’ʼ`]/g, "");

const markerWords = new Set(
  ["numero", "nro", "nr", "no", "number", "nummer", "talo", "hus", "house", "дом", "д", "номер", "будинок", "буд"].map(foldWord)
);

/** Street-type words of the callers' languages, read as the generic Finnish head of the name ("-katu", "-tie", "-kuja"). */
const typeWordHeads = new Map<string, string>(
  ([
    ["street", "katu"], ["st", "katu"], ["avenue", "katu"], ["road", "tie"], ["rd", "tie"], ["lane", "kuja"],
    ["улица", "katu"], ["улице", "katu"], ["улицу", "katu"], ["ул", "katu"], ["дорога", "tie"], ["шоссе", "tie"],
    ["переулок", "kuja"], ["вулиця", "katu"], ["вулиці", "katu"], ["вулицю", "katu"], ["вул", "katu"],
    ["провулок", "kuja"], ["дорогу", "tie"]
  ] as const).map(([word, head]) => [foldWord(word), head])
);

const isMarker = (token: Token): boolean => markerWords.has(foldWord(token.lower));
const typeHeadOf = (token: Token | undefined): string | undefined => (token ? typeWordHeads.get(foldWord(token.lower)) : undefined);

// --- Finnish inflection -----------------------------------------------------------------------------------------

const caseNames: Readonly<Record<string, string>> = {
  lla: "adessive -llä/-lla (on, at)", lle: "allative -lle (to)", lta: "ablative -ltä/-lta (from)",
  ssa: "inessive -ssä/-ssa (in)", sta: "elative -stä/-sta (out of)", n: "genitive -n", na: "essive -nä/-na",
  a: "partitive -a/-ä", ta: "partitive -ta/-tä", ksi: "translative -ksi"
};

interface HeadWord {
  nominative: string;
  /** Stem that the case endings attach to when it differs from the nominative (consonant gradation: katu -> kadu-). */
  stem: string;
}

/** Street-name head words whose inflected stems are known. Folded spelling (ä -> a). */
const headWords: readonly HeadWord[] = [
  { nominative: "katu", stem: "kadu" }, { nominative: "tie", stem: "tie" }, { nominative: "kuja", stem: "kuja" },
  { nominative: "polku", stem: "polu" }, { nominative: "tori", stem: "tori" }, { nominative: "kaari", stem: "kaare" },
  { nominative: "ranta", stem: "ranna" }, { nominative: "puistikko", stem: "puistiko" }, { nominative: "aukio", stem: "aukio" },
  { nominative: "puisto", stem: "puisto" }, { nominative: "esplanadi", stem: "esplanadi" }, { nominative: "bulevardi", stem: "bulevardi" }
];

const caseEndings = ["lla", "lle", "lta", "ssa", "sta", "ksi", "na", "ta", "n", "a"] as const;

interface BaseForm {
  text: string;
  rule: string;
}

/** Candidate nominative forms of a folded Finnish word with a case ending, each with the rule that produced it. */
export const finnishBaseForms = (foldedWord: string): BaseForm[] => {
  const forms: BaseForm[] = [];
  const seen = new Set<string>([foldedWord]);
  const add = (text: string, rule: string) => {
    if (text.length >= 4 && !seen.has(text)) { seen.add(text); forms.push({ text, rule }); }
  };
  for (const head of headWords) {
    for (const ending of caseEndings) {
      for (const stem of new Set([head.stem, head.nominative])) {
        const suffix = `${stem}${ending}`;
        if (foldedWord.length > suffix.length && foldedWord.endsWith(suffix)) {
          const gradation = stem !== head.nominative ? `, ${head.nominative} -> ${stem}-` : "";
          add(`${foldedWord.slice(0, -suffix.length)}${head.nominative}`, `Finnish ${caseNames[ending]}${gradation}`);
        }
      }
    }
  }
  for (const ending of caseEndings) {
    if (foldedWord.length - ending.length >= 4 && foldedWord.endsWith(ending)) {
      add(foldedWord.slice(0, -ending.length), `Finnish ${caseNames[ending]}`);
    }
  }
  return forms;
};

// --- Street matching --------------------------------------------------------------------------------------------

interface NameForm {
  group: StreetGroup;
  text: string;
  kind: "finnish" | "swedish" | "alternative";
  key: string;
}

const nameForms: readonly NameForm[] = streetGroups.flatMap((group): NameForm[] => [
  { group, text: group.street, kind: "finnish", key: phoneticKey(group.street) },
  { group, text: group.streetSv, kind: "swedish", key: phoneticKey(group.streetSv) },
  ...group.aliases.map((alias): NameForm => ({ group, text: alias, kind: "alternative", key: phoneticKey(alias) }))
]);

const MAX_WINDOW_TOKENS = 3;
const MIN_WINDOW_START_LETTERS = 3;

interface StreetMatch {
  group: StreetGroup;
  form: NameForm;
  similarity: number;
  first: number;
  last: number;
  heard: string;
  latin?: string;
  baseForm?: BaseForm;
  typeWord?: { raw: string; head: string };
}

const startsWithDigit = (token: Token): boolean => /^\p{N}/u.test(token.lower);

const bestFormsForWindow = (
  tokens: readonly Token[], first: number, last: number, minSimilarity: number
): StreetMatch[] => {
  const window = tokens.slice(first, last + 1);
  if (window.some((token) => startsWithDigit(token) || isMarker(token))) return [];
  if (window[0].lower.length < MIN_WINDOW_START_LETTERS) return [];
  const lastToken = window[window.length - 1];
  const heard = window.map((token) => token.raw).join(" ");
  const latin = window.map((token) => token.latin).join(" ");
  const transliterated = window.some((token) => token.cyrillic);

  interface Variant { text: string; baseForm?: BaseForm; typeWord?: { raw: string; head: string } }
  const variants: Variant[] = [{ text: latin }];
  const prefix = window.slice(0, -1).map((token) => token.latin).join(" ");
  for (const base of finnishBaseForms(foldLatin(lastToken.latin))) {
    variants.push({ text: `${prefix} ${base.text}`.trim(), baseForm: base });
  }
  const following = tokens[last + 1];
  const preceding = tokens[first - 1];
  const typeAfter = typeHeadOf(following);
  const typeBefore = typeHeadOf(preceding);
  if (typeAfter && following) variants.push({ text: `${latin} ${typeAfter}`, typeWord: { raw: following.raw, head: typeAfter } });
  if (typeBefore && preceding) variants.push({ text: `${latin} ${typeBefore}`, typeWord: { raw: preceding.raw, head: typeBefore } });

  const best = new Map<StreetGroup, StreetMatch>();
  for (const variant of variants) {
    const key = phoneticKey(variant.text);
    if (key.length < 4) continue;
    for (const form of nameForms) {
      const longest = Math.max(key.length, form.key.length);
      if (Math.abs(key.length - form.key.length) > (1 - minSimilarity) * longest) continue;
      const similarity = keySimilarity(key, form.key);
      if (similarity < minSimilarity) continue;
      const known = best.get(form.group);
      if (known && known.similarity >= similarity) continue;
      best.set(form.group, {
        group: form.group, form, similarity, first, last, heard,
        ...(transliterated ? { latin } : {}),
        ...(variant.baseForm ? { baseForm: variant.baseForm } : {}),
        ...(variant.typeWord ? { typeWord: variant.typeWord } : {})
      });
    }
  }
  return [...best.values()];
};

/** The best-matching window of the utterance and every other group that matched the same window. */
const findStreet = (tokens: readonly Token[], minSimilarity: number): StreetMatch[] => {
  let chosen: StreetMatch[] = [];
  let chosenScore = -1;
  for (let first = 0; first < tokens.length; first += 1) {
    for (let length = 1; length <= MAX_WINDOW_TOKENS && first + length <= tokens.length; length += 1) {
      const matches = bestFormsForWindow(tokens, first, first + length - 1, minSimilarity);
      if (!matches.length) continue;
      const top = Math.max(...matches.map((match) => match.similarity));
      // Prefer the better similarity, then the longer window (a full name over a fragment), then the earlier one.
      const score = top * 100 + length;
      if (score > chosenScore) { chosen = matches; chosenScore = score; }
    }
  }
  return chosen;
};

// --- House number -----------------------------------------------------------------------------------------------

interface HouseNumberMatch {
  value: number;
  /** The words or digits as heard, e.g. "kaksikymmentä" or "20a". */
  heard: string;
  first: number;
  last: number;
}

const DIGIT_NUMBER = /^([1-9]\d{0,2})([a-zåäö]?)$/iu;

const numberAt = (tokens: readonly Token[], index: number, allowWords: boolean): HouseNumberMatch | null => {
  const token = tokens[index];
  if (!token) return null;
  const digits = DIGIT_NUMBER.exec(token.lower);
  if (digits) return { value: Number(digits[1]), heard: token.raw, first: index, last: index };
  if (!allowWords) return null;
  const spoken = parseSpokenNumber(tokens.map((item) => item.lower), index);
  return spoken ? { value: spoken.value, heard: spoken.spoken, first: index, last: index + spoken.consumed - 1 } : null;
};

const MAX_TOKENS_AFTER_STREET = 4;
const MAX_GAP_WORDS = 2;

const findHouseNumber = (tokens: readonly Token[], first: number, last: number): HouseNumberMatch | null => {
  let gapWords = 0;
  let sawMarker = false;
  for (let index = last + 1; index < tokens.length && index <= last + MAX_TOKENS_AFTER_STREET; index += 1) {
    const token = tokens[index];
    if (isMarker(token)) { sawMarker = true; continue; }
    if (typeHeadOf(token)) continue;
    const number = numberAt(tokens, index, true);
    if (number) return gapWords === 0 || sawMarker ? number : null;
    if (/^\p{N}/u.test(token.lower)) return null;
    gapWords += 1;
    if (gapWords > MAX_GAP_WORDS) return null;
  }
  for (let index = first - 1; index >= 0 && index >= first - 3; index -= 1) {
    if (isMarker(tokens[index]) || typeHeadOf(tokens[index])) continue;
    return numberAt(tokens, index, false);
  }
  return null;
};

// --- Municipality -----------------------------------------------------------------------------------------------

interface MunicipalityMatch {
  municipality: Municipality;
  tokenIndex: number;
  heard: string;
  via: "finnish-stem" | "swedish-name" | "fuzzy";
  similarity: number;
}

/** Phonetic keys of street-name heads: a token that continues a municipality stem with one of these is a street ("Porintie"). */
const streetHeadKeys = ["katu", "kadu", "tie", "kuia", "polku", "polu", "tori", "kari", "kare", "ranta", "ranna", "puisto", "puistiko", "aukio", "hatan", "hatu"];
const MAX_CASE_SUFFIX_LETTERS = 7;

const stemKeys = municipalities.flatMap((municipality) => [
  ...municipality.stemsFi.map((stem) => ({ municipality, key: phoneticKey(stem), swedish: false })),
  ...municipality.namesSv.map((name) => ({ municipality, key: phoneticKey(name), swedish: true }))
]);

const matchMunicipalityToken = (token: Token): Omit<MunicipalityMatch, "tokenIndex" | "heard"> | null => {
  if (token.key.length < 3 || startsWithDigit(token)) return null;
  for (const { municipality, key, swedish } of stemKeys) {
    if (swedish) {
      if (token.key === key || token.key === `${key}s`) return { municipality, via: "swedish-name", similarity: 1 };
    } else if (token.key.startsWith(key) && token.key.length - key.length <= MAX_CASE_SUFFIX_LETTERS) {
      const rest = token.key.slice(key.length);
      if (rest && streetHeadKeys.some((head) => rest.includes(head))) continue;
      return { municipality, via: "finnish-stem", similarity: 1 };
    }
  }
  if (token.key.length < 5) return null;
  let best: Omit<MunicipalityMatch, "tokenIndex" | "heard"> | null = null;
  for (const { municipality, key, swedish } of stemKeys) {
    if (key.length < 4) continue;
    const lengths = swedish ? [token.key.length] : [key.length - 1, key.length, key.length + 1];
    for (const length of lengths) {
      if (length < 3 || length > token.key.length) continue;
      const similarity = keySimilarity(token.key.slice(0, length), key);
      if (similarity >= resolverSettings.minMunicipalitySimilarity && (!best || similarity > best.similarity)) {
        best = { municipality, via: "fuzzy", similarity };
      }
    }
  }
  return best;
};

const findMunicipality = (
  tokens: readonly Token[], taken: ReadonlySet<number>, anchor: number
): { chosen: MunicipalityMatch | null; others: MunicipalityMatch[] } => {
  const found: MunicipalityMatch[] = [];
  for (const token of tokens) {
    if (taken.has(token.index)) continue;
    const match = matchMunicipalityToken(token);
    if (match) found.push({ ...match, tokenIndex: token.index, heard: token.raw });
  }
  // The municipality closest to the street (preferring one after it, as in "Kauppakatu 14, Oulu") wins.
  const distance = (match: MunicipalityMatch) => (match.tokenIndex > anchor ? match.tokenIndex - anchor : (anchor - match.tokenIndex) + 0.5);
  const ranked = [...found].sort((a, b) => (b.similarity === 1 ? 1 : 0) - (a.similarity === 1 ? 1 : 0) || distance(a) - distance(b));
  return { chosen: ranked[0] ?? null, others: ranked.slice(1).filter((match) => match.municipality.id !== ranked[0].municipality.id) };
};

// --- Parsing and ranking ----------------------------------------------------------------------------------------

export interface ParsedAddress {
  /** The scheme used for Cyrillic text, or undefined when the text has no Cyrillic. */
  scheme: CyrillicScheme | undefined;
  street: { heard: string; matches: { street: string; similarity: number }[] } | null;
  houseNumber: { value: number; heard: string } | null;
  municipality: { heard: string; name: string; via: MunicipalityMatch["via"] } | null;
  /** Other municipality names in the utterance that were not used. */
  ignoredMunicipalities: string[];
}

export interface ResolveResult {
  parsed: ParsedAddress;
  candidates: AddressCandidate[];
  /** True when two or more candidates share the top score: the resolver could not choose between them. */
  ambiguous: boolean;
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const SCORE_TIE = 1e-9;
/** Longer input is cut off: the resolver is meant for one or two spoken sentences. */
export const MAX_UTTERANCE_CHARS = 1000;

const streetReason = (match: StreetMatch, scheme: CyrillicScheme | undefined): string => {
  const steps: string[] = [];
  if (match.latin) steps.push(`transliterated (${scheme === "uk" ? "Ukrainian" : scheme === "ru" ? "Russian" : "Cyrillic"} scheme) as “${match.latin}”`);
  if (match.baseForm) steps.push(`${match.baseForm.rule} ending removed: “${match.baseForm.text}”`);
  if (match.typeWord) steps.push(`“${match.typeWord.raw}” read as the street ending -${match.typeWord.head}`);
  const named = match.form.kind === "swedish"
    ? `the Swedish name “${match.form.text}” of ${match.group.street}`
    : match.form.kind === "alternative"
      ? `the alternative name “${match.form.text}” of ${match.group.street}`
      : `“${match.form.text}”`;
  const how = match.similarity >= 1 ? "matches" : `is ${percent(match.similarity)} similar to`;
  return `Street: heard “${match.heard}”${steps.length ? `, ${steps.join(", ")}` : ""}; ${how} ${named}.`;
};

const municipalityName = (municipality: Municipality): string =>
  municipality.sv === municipality.fi ? municipality.fi : `${municipality.fi} / ${municipality.sv}`;

export const parseSpokenAddress = (utterance: string, options: ResolveOptions = {}): ParsedAddress =>
  resolveDetailed(utterance, options).parsed;

/** Everything the resolver found, including the parse. `resolveAddress` returns only the candidates. */
export const resolveDetailed = (utterance: string, options: ResolveOptions = {}): ResolveResult => {
  const settings = resolverSettings;
  const minSimilarity = options.minStreetSimilarity ?? settings.minStreetSimilarity;
  const text = utterance.slice(0, MAX_UTTERANCE_CHARS);
  const cyrillic = hasCyrillic(text);
  const scheme = cyrillic
    ? options.lang === "uk" ? "uk" : options.lang === "ru" ? "ru" : detectCyrillicScheme(text)
    : undefined;
  const tokens = tokenize(text, scheme);
  const matches = findStreet(tokens, minSimilarity);
  const empty: ParsedAddress = { scheme, street: null, houseNumber: null, municipality: null, ignoredMunicipalities: [] };
  if (!matches.length) return { parsed: empty, candidates: [], ambiguous: false };

  const window = matches[0];
  const number = findHouseNumber(tokens, window.first, window.last);
  const taken = new Set<number>();
  for (let index = window.first; index <= window.last; index += 1) taken.add(index);
  if (number) for (let index = number.first; index <= number.last; index += 1) taken.add(index);
  const typeIndexes = [tokens[window.first - 1], tokens[window.last + 1]].filter((token) => typeHeadOf(token));
  typeIndexes.forEach((token) => taken.add(token.index));
  const { chosen: municipality, others } = findMunicipality(tokens, taken, number ? number.last : window.last);

  const houseNumber = number?.value ?? null;
  const candidates: AddressCandidate[] = [];
  // Street names that match the same spoken words share the evidence in proportion to similarity^6, so two names
  // that match equally well (Pohjoisesplanadi / Eteläesplanadi for "Esplanadi") never both look confident.
  const weights = matches.map((match) => match.similarity ** 6);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const sharedMunicipalityReason = municipality
    ? `Municipality: heard “${municipality.heard}”${municipality.via === "fuzzy" ? `, ${percent(municipality.similarity)} similar to` : " ="} ${municipalityName(municipality.municipality)}.`
    : null;

  for (const [matchIndex, match] of matches.entries()) {
    const entries = entriesWithSlug(match.group.slug);
    const exact = match.similarity >= 1;
    const share = weights[matchIndex] / totalWeight;
    const scriptFactor = cyrillic ? settings.cyrillicFactor : 1;
    const streetFactor = match.similarity ** 3;
    const reasons: string[] = [streetReason(match, scheme)];

    const present = municipality
      ? entries.filter((entry) => entry.municipalityId === municipality.municipality.id)
      : entries;
    const confusables = streetGroups
      .filter((group) => group.slug !== match.group.slug)
      .flatMap((group) => {
        const similarity = Math.max(...[group.street, group.streetSv].map((name) => keySimilarity(phoneticKey(name), match.form.key)));
        return similarity >= settings.confusableSimilarity ? [{ group, similarity }] : [];
      });

    for (const entry of present) {
      const inRange = houseNumber === null ? null : isHouseNumberInRange(entry, houseNumber);
      const numberFactor = houseNumber === null ? settings.noHouseNumberFactor : inRange ? 1 : settings.outOfRangeFactor;
      const evidence = streetFactor * numberFactor * scriptFactor * share;
      const cap = municipality ? settings.maxWithMunicipality : settings.maxWithoutMunicipality;
      let confidence: number;
      const entryReasons = [...reasons];

      if (houseNumber === null) {
        entryReasons.push("No house number heard: the position is only known for the street.");
      } else if (inRange) {
        entryReasons.push(`House number ${houseNumber}${number && number.heard !== String(houseNumber) ? ` (heard “${number.heard}”)` : ""} is inside the range ${entry.houseNumbers[0]}–${entry.houseNumbers[1]} of this synthetic street.`);
      } else {
        entryReasons.push(`House number ${houseNumber} is outside the range ${entry.houseNumbers[0]}–${entry.houseNumbers[1]} of this synthetic street: check it with the caller.`);
      }

      if (municipality && sharedMunicipalityReason) {
        entryReasons.push(sharedMunicipalityReason);
        confidence = Math.min(cap, evidence * cap);
      } else {
        const total = Math.min(cap, evidence * cap);
        confidence = total / entries.length;
        entryReasons.push("No municipality named.");
        entryReasons.push(entries.length > 1
          ? `The street exists in ${entries.length} municipalities of this synthetic gazetteer (${entries.map((item) => municipalityById(item.municipalityId).fi).join(", ")}) and none was named: the evidence is the same for all ${entries.length}. Ask for the municipality.`
          : `Only ${municipalityById(entry.municipalityId).fi} has this street in the synthetic gazetteer; a national register would hold many more, so this is not enough to be confident.`);
      }
      if (!exact || municipality?.via === "fuzzy") confidence = Math.min(confidence, settings.maxInexactStreet);
      for (const confusable of confusables.filter((item) => item.group.entries.some((other) => other.municipalityId === entry.municipalityId))) {
        entryReasons.push(`Similar street name in ${municipalityById(entry.municipalityId).fi}: ${confusable.group.street} (${percent(confusable.similarity)} similar).`);
      }
      candidates.push({
        entry, houseNumber, municipalityMatched: municipality !== null, confidence, reasons: entryReasons,
        needsHumanConfirmation: true, label: entryLabel(entry, houseNumber)
      });
    }

    if (municipality && present.length === 0) {
      // The caller named a municipality that has no such street here: keep the street, at low confidence.
      for (const entry of entries) {
        const numberFactor = houseNumber === null ? settings.noHouseNumberFactor : isHouseNumberInRange(entry, houseNumber) ? 1 : settings.outOfRangeFactor;
        const confidence = Math.min(settings.maxInexactStreet, (streetFactor * numberFactor * scriptFactor * share * settings.streetElsewhereFactor * settings.maxWithMunicipality) / entries.length);
        candidates.push({
          entry, houseNumber, municipalityMatched: false, confidence,
          reasons: [
            ...reasons,
            sharedMunicipalityReason ?? "",
            `“${entry.street}” is not in the synthetic gazetteer for ${municipality.municipality.fi}; it exists in ${entries.length} other municipalit${entries.length === 1 ? "y" : "ies"}. Either the municipality was misheard or this gazetteer is incomplete.`
          ].filter(Boolean),
          needsHumanConfirmation: true, label: entryLabel(entry, houseNumber)
        });
      }
    }
  }

  const order = new Map(streetGroups.flatMap((group) => group.entries).map((entry, index) => [entry.id, index]));
  candidates.sort((a, b) => b.confidence - a.confidence || (order.get(a.entry.id) ?? 0) - (order.get(b.entry.id) ?? 0));
  const limited = candidates.slice(0, options.maxCandidates ?? 8);
  const ambiguous = limited.length > 1 && limited[0].confidence - limited[1].confidence < SCORE_TIE;

  return {
    parsed: {
      scheme,
      street: { heard: window.heard, matches: matches.map((match) => ({ street: match.group.street, similarity: match.similarity })) },
      houseNumber: number ? { value: number.value, heard: number.heard } : null,
      municipality: municipality ? { heard: municipality.heard, name: municipalityName(municipality.municipality), via: municipality.via } : null,
      ignoredMunicipalities: others.map((match) => match.heard)
    },
    candidates: limited,
    ambiguous
  };
};

/** Ranked address candidates for a transcript sentence. Empty when no street name was recognised. */
export const resolveAddress = (utterance: string, options: ResolveOptions = {}): AddressCandidate[] =>
  resolveDetailed(utterance, options).candidates;

/** Candidates that share the top score (more than one means the resolver could not choose). */
export const topCandidates = (candidates: readonly AddressCandidate[]): AddressCandidate[] =>
  candidates.length ? candidates.filter((candidate) => candidates[0].confidence - candidate.confidence < SCORE_TIE) : [];

// --- Handset position -------------------------------------------------------------------------------------------

/** A handset position as delivered by AML (published: it arrives in under 10 s). */
export interface AmlPoint {
  lat: number;
  lon: number;
  /** The accuracy radius the handset reports, in metres. */
  accuracyMeters?: number;
}

export interface HandsetThresholds {
  /** At or below this distance the spoken address and the handset agree. */
  agreeMeters: number;
  /** Above this distance they conflict. Between the two the result is unclear. */
  conflictMeters: number;
}

export const defaultHandsetThresholds: HandsetThresholds = { agreeMeters: 300, conflictMeters: 3000 };

export type HandsetVerdict = "agrees" | "conflict" | "unclear";

export interface HandsetComparison {
  candidate: AddressCandidate;
  distanceMeters: number;
  verdict: HandsetVerdict;
  /** "agrees (<= 300 m)", "conflict (> 3 km)" or "unclear (300 m - 3 km)". */
  label: string;
}

const thresholdText = (meters: number): string => (meters < 1000 ? `${Math.round(meters)} m` : `${+(meters / 1000).toFixed(1)} km`);

const thresholdLabel = (verdict: HandsetVerdict, thresholds: HandsetThresholds): string => {
  const agree = thresholdText(thresholds.agreeMeters);
  const conflict = thresholdText(thresholds.conflictMeters);
  if (verdict === "agrees") return `agrees (<= ${agree})`;
  if (verdict === "conflict") return `conflict (> ${conflict})`;
  return `unclear (${agree} - ${conflict})`;
};

/** Distance and verdict of every candidate against the handset position. Candidate order is kept. */
export const compareWithHandset = (
  candidates: readonly AddressCandidate[], aml: AmlPoint, thresholds: HandsetThresholds = defaultHandsetThresholds
): HandsetComparison[] =>
  candidates.map((candidate) => {
    const distanceMeters = haversineMeters(candidate.entry.position, [aml.lat, aml.lon]);
    const verdict: HandsetVerdict = distanceMeters <= thresholds.agreeMeters ? "agrees"
      : distanceMeters > thresholds.conflictMeters ? "conflict" : "unclear";
    return { candidate, distanceMeters, verdict, label: thresholdLabel(verdict, thresholds) };
  });

export interface HandsetOverview {
  /**
   * agrees: a best-ranked spoken candidate is within the agree distance.
   * handset-prefers-other: a lower-ranked candidate agrees and the top one does not.
   * conflict: no candidate is within the conflict distance.
   * unclear: everything else.
   * no-candidates: nothing was recognised in the speech.
   */
  status: "agrees" | "handset-prefers-other" | "conflict" | "unclear" | "no-candidates";
  /** Index (in the comparison list) of the candidate nearest to the handset among those that agree, when one does. */
  supportedIndex: number | null;
  /** How many candidates are within the agree distance. The handset singles one out only when this is 1. */
  agreeingCount: number;
  /** True when several candidates tied on the spoken evidence and the handset position singles exactly one out. */
  resolvesAmbiguity: boolean;
  nearestMeters: number | null;
}

export const handsetOverview = (comparisons: readonly HandsetComparison[]): HandsetOverview => {
  if (!comparisons.length) return { status: "no-candidates", supportedIndex: null, agreeingCount: 0, resolvesAmbiguity: false, nearestMeters: null };
  const nearestMeters = Math.min(...comparisons.map((item) => item.distanceMeters));
  const agreeing = comparisons.flatMap((item, index) => (item.verdict === "agrees" ? [index] : []));
  if (!agreeing.length) {
    const status = comparisons.every((item) => item.verdict === "conflict") ? "conflict" : "unclear";
    return { status, supportedIndex: null, agreeingCount: 0, resolvesAmbiguity: false, nearestMeters };
  }
  const supportedIndex = agreeing.reduce((best, index) => (comparisons[index].distanceMeters < comparisons[best].distanceMeters ? index : best));
  const topIds = new Set(topCandidates(comparisons.map((item) => item.candidate)).map((candidate) => candidate.entry.id));
  const supportedIsTop = topIds.has(comparisons[supportedIndex].candidate.entry.id);
  return {
    status: supportedIsTop ? "agrees" : "handset-prefers-other",
    supportedIndex,
    agreeingCount: agreeing.length,
    resolvesAmbiguity: supportedIsTop && topIds.size > 1 && agreeing.length === 1,
    nearestMeters
  };
};
