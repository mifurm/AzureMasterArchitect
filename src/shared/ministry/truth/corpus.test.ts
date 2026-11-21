// @vitest-environment node

import { describe, expect, it } from "vitest";
import { corpusDisclaimer, generateCall, generateCorpus } from "./corpus.js";
import { municipalities, streets } from "./lexicon.js";
import { fillTemplate, phrasebooks } from "./phrasebook.js";
import { corpusLanguages, incidentClasses } from "./types.js";

describe("corpus generation", () => {
  const corpus = generateCorpus({ seed: 112, callsPerLanguage: 25 });

  it("is reproducible by seed and differs between seeds", () => {
    expect(generateCorpus({ seed: 112, callsPerLanguage: 25 })).toEqual(corpus);
    expect(generateCorpus({ seed: 113, callsPerLanguage: 25 })).not.toEqual(corpus);
  });

  it("keeps call ids and content stable when the corpus grows", () => {
    const larger = generateCorpus({ seed: 112, callsPerLanguage: 40 });
    for (const call of corpus) expect(larger.find((other) => other.id === call.id)).toEqual(call);
    expect(new Set(larger.map((call) => call.id)).size).toBe(larger.length);
    expect(corpus[0].id).toBe("fi-112-001");
    expect(generateCall("uk", 112, 4).id).toBe("uk-112-005");
  });

  it("covers all six languages with three caller utterances per call", () => {
    expect(corpus).toHaveLength(6 * 25);
    for (const lang of corpusLanguages) {
      const calls = corpus.filter((call) => call.lang === lang);
      expect(calls).toHaveLength(25);
      for (const call of calls) {
        expect(call.utterances.map((utterance) => utterance.topic)).toEqual(["incident", "address", "contact"]);
      }
    }
  });

  it("restricts the corpus to the requested languages", () => {
    const only = generateCorpus({ seed: 1, callsPerLanguage: 3, languages: ["sv", "ar"] });
    expect(only.map((call) => call.lang)).toEqual(["sv", "sv", "sv", "ar", "ar", "ar"]);
  });

  it("carries exact-substring spans and the four entity kinds", () => {
    for (const call of corpus) {
      const entities = call.utterances.flatMap((utterance) => {
        for (const entity of utterance.entities) {
          expect(utterance.reference, `${call.id} ${entity.kind}`).toContain(entity.span);
        }
        return utterance.entities;
      });
      expect(entities.map((entity) => entity.kind)).toEqual(["incident", "address", "phone", "age"]);
      expect(entities[0].value).toBe(call.incident);
    }
  });

  it("uses every incident class in every language", () => {
    for (const lang of corpusLanguages) {
      const classes = new Set(corpus.filter((call) => call.lang === lang).map((call) => call.incident));
      expect([...classes].sort()).toEqual([...incidentClasses].sort());
    }
  });

  it("uses obviously synthetic 555 phone numbers and plausible ages", () => {
    for (const call of corpus) {
      const phone = call.utterances[2].entities[0];
      expect(phone.span).toMatch(/^(?:0\d{2}|\+358 \d{2}) 555 01\d{2}$/);
      expect(phone.value).toMatch(/^358(?:4\d|50)55501\d{2}$/);
      const age = Number(call.utterances[2].entities[1].value);
      expect(age).toBeGreaterThanOrEqual(3);
      expect(age).toBeLessThanOrEqual(94);
    }
  });

  it("varies streets, municipalities and phrasing", () => {
    const wide = generateCorpus({ seed: 5, callsPerLanguage: 120, languages: ["fi"] });
    const addresses = new Set(wide.map((call) => call.utterances[1].entities[0].value.split(" ")[0]));
    expect(addresses.size).toBeGreaterThanOrEqual(10);
    const references = new Set(wide.map((call) => call.utterances[1].reference.replace(/\d+/g, "#").split(" ")[0]));
    expect(references.size).toBeGreaterThanOrEqual(2);
  });

  it("uses the bilingual Finnish and Swedish municipality names", () => {
    const swedish = generateCorpus({ seed: 9, callsPerLanguage: 200, languages: ["sv"] })
      .map((call) => call.utterances[1].reference).join(" ");
    expect(swedish).toContain("Åbo");
    expect(swedish).toContain("Helsingfors");
    const finnish = generateCorpus({ seed: 9, callsPerLanguage: 200, languages: ["fi"] })
      .map((call) => call.utterances[1].reference).join(" ");
    expect(finnish).toMatch(/Turussa|Turku/);
    expect(finnish).toContain("Helsingissä");
  });

  it("rejects an impossible corpus size", () => {
    expect(() => generateCorpus({ seed: 1, callsPerLanguage: -1 })).toThrow(RangeError);
    expect(() => generateCorpus({ seed: 1, callsPerLanguage: 1.5 })).toThrow(RangeError);
  });

  it("states that the texts are synthetic and not validated by native speakers", () => {
    expect(corpusDisclaimer).toMatch(/synthetic/i);
    expect(corpusDisclaimer).toMatch(/NOT validated by native speakers/);
  });
});

describe("phrasebook", () => {
  it("agrees the age noun with the numeral in Russian, Ukrainian and Arabic", () => {
    const ru = phrasebooks.ru.ageUnit!;
    expect([1, 2, 5, 11, 21, 22, 34, 111].map(ru)).toEqual(["год", "года", "лет", "лет", "год", "года", "года", "лет"]);
    const uk = phrasebooks.uk.ageUnit!;
    expect([1, 3, 5, 11, 21, 24, 100].map(uk)).toEqual(["рік", "роки", "років", "років", "рік", "роки", "років"]);
    const ar = phrasebooks.ar.ageUnit!;
    expect([4, 10, 11, 58].map(ar)).toEqual(["سنوات", "سنوات", "سنة", "سنة"]);
  });

  it("fills placeholders and lifts span tags", () => {
    const filled = fillTemplate("Olen <s>{street} {n}</s>, numero <p>{phone}</p>.", { street: "Aurakatu", n: "12", phone: "040 555 0112" });
    expect(filled.text).toBe("Olen Aurakatu 12, numero 040 555 0112.");
    expect(filled.spans).toEqual({ s: "Aurakatu 12", p: "040 555 0112" });
    expect(() => fillTemplate("{missing}", {})).toThrow(RangeError);
  });

  it("offers every language three phrasings per incident class and per address", () => {
    for (const lang of corpusLanguages) {
      for (const incident of incidentClasses) expect(phrasebooks[lang].incidents[incident]).toHaveLength(3);
      expect(phrasebooks[lang].addresses.length).toBeGreaterThanOrEqual(3);
      expect(phrasebooks[lang].contacts.some((contact) => contact.adult)).toBe(true);
    }
  });

  it("has a name for every municipality and street in every language", () => {
    for (const lang of corpusLanguages) {
      for (const municipality of municipalities) expect(municipality.names[lang].length).toBeGreaterThan(2);
      for (const street of streets) expect(street.names[lang].length).toBeGreaterThan(3);
    }
  });
});
