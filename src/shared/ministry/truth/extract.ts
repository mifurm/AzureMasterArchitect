import {
  ageWords, foldedFunctionWords, houseNumberMarkers, incidentCues, municipalityIdOf, municipalityPrepositions,
  streetNameEndings
} from "./lexicon.js";
import {
  digitsOf, foldText, isPlausibleMobileNumber, normaliseAddress, normaliseAge, normalisePhone, normaliseStreet
} from "./normalise.js";
import { tokenizeWithOffsets } from "./wer.js";
import { perLanguage, type CorpusLang, type ExtractedEntity, type IncidentClass } from "./types.js";

export * from "./normalise.js";

interface Word {
  folded: string;
  start: number;
  end: number;
  /** ASCII digits when the word is a number, else null. */
  digits: string | null;
  plus: boolean;
}

interface CueWord {
  value: string;
  prefix: boolean;
}

interface Cue {
  incident: IncidentClass;
  words: readonly CueWord[];
}

const compileCue = (incident: IncidentClass, cue: string): Cue => ({
  incident,
  words: cue.split(" ").map((word) => word.endsWith("*")
    ? { value: foldText(word.slice(0, -1)), prefix: true }
    : { value: foldText(word), prefix: false })
});

const cuesByLanguage = perLanguage((lang): readonly Cue[] =>
  (Object.entries(incidentCues[lang]) as [IncidentClass, readonly string[]][])
    .flatMap(([incident, cues]) => cues.map((cue) => compileCue(incident, cue))));

const foldAll = (words: readonly string[]): ReadonlySet<string> => new Set(words.map(foldText));

const languageRules = perLanguage((lang) => ({
  ageUnits: foldAll(ageWords[lang].exact),
  agePrefixes: ageWords[lang].prefixes.map(foldText),
  ageTrailing: foldAll(ageWords[lang].trailing),
  markers: foldAll(houseNumberMarkers[lang]),
  prepositions: foldAll(municipalityPrepositions[lang])
}));

const prepare = (text: string): Word[] =>
  tokenizeWithOffsets(text).map((token) => {
    const isNumber = /^\+?\p{Nd}+$/u.test(token.text);
    return {
      folded: foldText(token.text),
      start: token.start,
      end: token.end,
      digits: isNumber ? digitsOf(token.text) : null,
      plus: token.text.startsWith("+")
    };
  });

const maxAge = 120;
const maxShortNumberDigits = 3;
const minPhoneDigits = 6;
const minStreetNameLength = 3;

const makeEntity = (
  text: string, words: readonly Word[], first: number, last: number,
  kind: ExtractedEntity["kind"], value: string, plausible = true, issue?: string
): ExtractedEntity => {
  const start = words[first].start;
  const end = words[last].end;
  return { kind, value, span: text.slice(start, end), start, end, plausible, ...(issue ? { issue } : {}) };
};

/**
 * Rule-based extraction of the incident class, address, callback number and patient age from a transcript.
 * The rules tolerate inflection, folded diacritics and merged or split digits. A word counts as a street name when a
 * municipality follows the house number or when it ends like a street name; an address without municipality is
 * returned but marked implausible. Entities are claimed in a fixed order (age, phone, address, incident) so that one
 * word never feeds two entities.
 */
export const extractEntities = (text: string, lang: CorpusLang): ExtractedEntity[] => {
  const words = prepare(text);
  const rules = languageRules[lang];
  const claimed = new Set<number>();
  const found: ExtractedEntity[] = [];
  const claim = (first: number, last: number) => {
    for (let index = first; index <= last; index += 1) claimed.add(index);
  };
  const free = (index: number) => index >= 0 && index < words.length && !claimed.has(index);

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (!free(i) || word.digits === null || word.plus || word.digits.length > maxShortNumberDigits) continue;
    const unit = words[i + 1];
    if (!free(i + 1) || !unit) continue;
    const isUnit = rules.ageUnits.has(unit.folded) || rules.agePrefixes.some((prefix) => unit.folded.startsWith(prefix));
    if (!isUnit) continue;
    const last = free(i + 2) && rules.ageTrailing.has(words[i + 2]?.folded) ? i + 2 : i + 1;
    const age = Number(word.digits);
    found.push(makeEntity(text, words, i, last, "age", normaliseAge(word.digits), age <= maxAge,
      age <= maxAge ? undefined : `Age ${age} is outside 0-${maxAge}`));
    claim(i, last);
    i = last;
  }

  for (let i = 0; i < words.length; i += 1) {
    if (!free(i) || words[i].digits === null) continue;
    let last = i;
    while (free(last + 1) && words[last + 1].digits !== null) last += 1;
    const digits = words.slice(i, last + 1).map((word) => word.digits).join("");
    if (words[i].plus || digits.length >= minPhoneDigits) {
      const value = normalisePhone(digits);
      const plausible = isPlausibleMobileNumber(value);
      found.push(makeEntity(text, words, i, last, "phone", value, plausible,
        plausible ? undefined : `${value.length} digits is not a Finnish mobile number`));
      claim(i, last);
    }
    i = last;
  }

  for (let i = 0; i < words.length; i += 1) {
    const number = words[i];
    if (!free(i) || number.digits === null || number.plus) continue;
    if (number.digits.length > maxShortNumberDigits || number.digits.startsWith("0")) continue;
    let nameIndex = i - 1;
    if (free(nameIndex) && rules.markers.has(words[nameIndex].folded)) nameIndex -= 1;
    if (!free(nameIndex)) continue;
    const name = words[nameIndex];
    if (name.digits !== null || name.folded.length < minStreetNameLength || foldedFunctionWords[lang].has(name.folded)) continue;

    let last = i;
    let municipalityIndex = i + 1;
    if (free(municipalityIndex) && rules.prepositions.has(words[municipalityIndex].folded)) municipalityIndex += 1;
    const municipality = free(municipalityIndex) ? municipalityIdOf(words[municipalityIndex].folded, lang) : undefined;
    if (municipality) last = municipalityIndex;
    else if (!streetNameEndings[lang].test(name.folded)) continue;

    const street = normaliseStreet(text.slice(name.start, name.end), lang);
    found.push(makeEntity(text, words, nameIndex, last, "address", normaliseAddress(street, number.digits, municipality),
      municipality !== undefined, municipality ? undefined : "Municipality missing"));
    claim(nameIndex, last);
  }

  let earliest: { cue: Cue; at: number } | undefined;
  for (let i = 0; i < words.length && !earliest; i += 1) {
    for (const cue of cuesByLanguage[lang]) {
      const matches = cue.words.every((cueWord, offset) => {
        const word = words[i + offset];
        return free(i + offset) && (cueWord.prefix ? word.folded.startsWith(cueWord.value) : word.folded === cueWord.value);
      });
      if (matches) {
        earliest = { cue, at: i };
        break;
      }
    }
  }
  if (earliest) {
    found.push(makeEntity(text, words, earliest.at, earliest.at + earliest.cue.words.length - 1,
      "incident", earliest.cue.incident));
  }

  return found.sort((a, b) => a.start - b.start);
};
