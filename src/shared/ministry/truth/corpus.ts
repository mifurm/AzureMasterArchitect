import { createRng, type Rng } from "../core/rng.js";
import { municipalities, streets } from "./lexicon.js";
import { normaliseAddress, normalisePhone, normaliseStreet } from "./normalise.js";
import { fillTemplate, phrasebooks } from "./phrasebook.js";
import {
  corpusLanguages, incidentClasses,
  type CorpusLang, type IncidentClass, type TruthEntity
} from "./types.js";

export const corpusDisclaimer =
  "All calls are synthetic: templated phrasing, invented street and house-number combinations and obviously fictional 555 phone numbers. " +
  "The texts are NOT validated by native speakers, contain no real caller data and are not recordings.";

export type UtteranceTopic = "incident" | "address" | "contact";

export interface SyntheticUtterance {
  id: string;
  topic: UtteranceTopic;
  /** What a correct recogniser would write. */
  reference: string;
  entities: TruthEntity[];
}

export interface SyntheticCall {
  id: string;
  lang: CorpusLang;
  incident: IncidentClass;
  /** Three caller utterances: incident and symptom, address, callback number and patient age. */
  utterances: SyntheticUtterance[];
}

export interface CorpusOptions {
  seed: number | string;
  callsPerLanguage: number;
  languages?: readonly CorpusLang[];
}

const mobileCodes = ["40", "41", "44", "45", "46", "50"] as const;

const makePhone = (rng: Rng): string => {
  const code = rng.pick(mobileCodes);
  const tail = `01${rng.int(0, 9)}${rng.int(0, 9)}`;
  return rng.chance(0.6) ? `0${code} 555 ${tail}` : `+358 ${code} 555 ${tail}`;
};

const callId = (lang: CorpusLang, seed: number | string, index: number): string =>
  `${lang}-${seed}-${String(index + 1).padStart(3, "0")}`;

const requireSpan = (span: string | undefined, kind: string): string => {
  if (span === undefined) throw new RangeError(`Template for ${kind} has no tagged span`);
  return span;
};

/** One synthetic call. Independent of every other call, so ids and content stay stable when the corpus size changes. */
export const generateCall = (lang: CorpusLang, seed: number | string, index: number): SyntheticCall => {
  const rng = createRng(`${seed}:${lang}:${index}`);
  const book = phrasebooks[lang];
  const id = callId(lang, seed, index);
  const classOffset = createRng(`${seed}:incident-classes`).int(0, incidentClasses.length - 1);
  const incident = incidentClasses[(index + classOffset) % incidentClasses.length];

  const symptom = fillTemplate(rng.pick(book.incidents[incident]), {});
  const opener = rng.chance(0.5) ? `${rng.pick(book.openers)} ` : "";
  const incidentUtterance: SyntheticUtterance = {
    id: `${id}-u1`,
    topic: "incident",
    reference: `${opener}${symptom.text}`,
    entities: [{ kind: "incident", value: incident, span: requireSpan(symptom.spans.s, "incident") }]
  };

  const street = rng.pick(streets);
  const municipality = rng.pick(municipalities);
  const houseNumber = rng.int(1, 199);
  const place = fillTemplate(rng.pick(book.addresses), {
    street: street.names[lang],
    streetAde: street.finnishAdessive,
    n: String(houseNumber),
    mun: municipality.names[lang],
    munLoc: municipality.finnishLocative
  });
  const addressUtterance: SyntheticUtterance = {
    id: `${id}-u2`,
    topic: "address",
    reference: place.text,
    entities: [{
      kind: "address",
      value: normaliseAddress(normaliseStreet(street.names[lang], lang), houseNumber, municipality.id),
      span: requireSpan(place.spans.s, "address")
    }]
  };

  const contactTemplate = rng.pick(book.contacts);
  const age = contactTemplate.adult ? rng.int(18, 94) : rng.int(3, 94);
  const phone = makePhone(rng);
  const contact = fillTemplate(contactTemplate.text, {
    phone,
    age: String(age),
    unit: book.ageUnit?.(age) ?? ""
  });
  const contactUtterance: SyntheticUtterance = {
    id: `${id}-u3`,
    topic: "contact",
    reference: contact.text,
    entities: [
      { kind: "phone", value: normalisePhone(phone), span: requireSpan(contact.spans.p, "phone") },
      { kind: "age", value: String(age), span: requireSpan(contact.spans.a, "age") }
    ]
  };

  return { id, lang, incident, utterances: [incidentUtterance, addressUtterance, contactUtterance] };
};

export const generateCorpus = (options: CorpusOptions): SyntheticCall[] => {
  const { seed, callsPerLanguage, languages = corpusLanguages } = options;
  if (!Number.isInteger(callsPerLanguage) || callsPerLanguage < 0) {
    throw new RangeError("callsPerLanguage must be a non-negative integer");
  }
  return languages.flatMap((lang) =>
    Array.from({ length: callsPerLanguage }, (_unused, index) => generateCall(lang, seed, index)));
};
