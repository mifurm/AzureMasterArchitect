// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  MAX_UTTERANCE_CHARS, compareWithHandset, defaultHandsetThresholds, finnishBaseForms, handsetOverview, parseSpokenAddress,
  resolveAddress, resolveDetailed, resolverSettings, topCandidates
} from "./address.js";
import { evaluateNoise, evaluateResolver } from "./address-eval.js";
import { addressEvalSet, heldOutUtterances, outOfScopeUtterances, tunedUtterances } from "./address-eval-set.js";
import {
  duplicatedStreetGroups, entryById, entryLabel, gazetteer, isHouseNumberInRange, municipalities, municipalityById, streetGroups
} from "./gazetteer.js";
import { haversineMeters, offsetPoint } from "./geo.js";
import { parseSpokenNumber } from "./numberwords.js";
import { detectCyrillicScheme, phoneticKey, phoneticSimilarity, transliterate } from "./translit.js";

describe("synthetic gazetteer", () => {
  it("holds 60-80 synthetic entries with unique ids", () => {
    expect(gazetteer.length).toBeGreaterThanOrEqual(60);
    expect(gazetteer.length).toBeLessThanOrEqual(80);
    expect(new Set(gazetteer.map((entry) => entry.id)).size).toBe(gazetteer.length);
    expect(gazetteer.every((entry) => entry.synthetic === true)).toBe(true);
  });

  it("duplicates the seven named streets in at least five municipalities each", () => {
    const counts = new Map(duplicatedStreetGroups().map((group) => [group.street, group.entries.length]));
    for (const street of ["Mannerheimintie", "Kauppakatu", "Asemakatu", "Kirkkotie", "Aleksanterinkatu", "Satamakatu", "Koulukatu"]) {
      expect(counts.get(street) ?? 0).toBeGreaterThanOrEqual(5);
    }
  });

  it("has similar names in one municipality, and Finnish and Swedish names for the bilingual ones", () => {
    const pori = gazetteer.filter((entry) => entry.municipalityId === "pori").map((entry) => entry.street);
    expect(pori).toEqual(expect.arrayContaining(["Kauppakatu", "Kauppakuja"]));
    const pairs = [["helsinki", "Helsingfors"], ["turku", "Åbo"], ["vaasa", "Vasa"], ["espoo", "Esbo"], ["porvoo", "Borgå"],
      ["kauniainen", "Grankulla"], ["kemionsaari", "Kimitoön"], ["raasepori", "Raseborg"]] as const;
    for (const [id, swedish] of pairs) {
      expect(municipalityById(id).sv).toBe(swedish);
      expect(municipalityById(id).swedishOfficial).toBe(true);
    }
    for (const id of ["oulu", "kuopio", "pori", "kerava", "tampere", "rovaniemi", "inari"]) expect(municipalities.some((item) => item.id === id)).toBe(true);
    expect(entryById("mannerheimintie@helsinki").streetSv).toBe("Mannerheimvägen");
  });

  it("keeps every street within 3 km of its municipality centre and gives each street name a distinct phonetic key", () => {
    for (const entry of gazetteer) {
      expect(haversineMeters(entry.position, municipalityById(entry.municipalityId).position)).toBeLessThan(3000);
    }
    const owners = new Map<string, Set<string>>();
    for (const group of streetGroups) {
      for (const name of [group.street, group.streetSv]) {
        const key = phoneticKey(name);
        owners.set(key, (owners.get(key) ?? new Set()).add(group.slug));
      }
    }
    expect([...owners.values()].filter((slugs) => slugs.size > 1)).toEqual([]);
  });

  it("labels entries in either language and checks house-number ranges", () => {
    const entry = entryById("mannerheimintie@helsinki");
    expect(entryLabel(entry, 20)).toBe("Mannerheimintie 20, Helsinki");
    expect(entryLabel(entry, 20, "sv")).toBe("Mannerheimvägen 20, Helsingfors");
    expect(isHouseNumberInRange(entry, 120)).toBe(true);
    expect(isHouseNumberInRange(entry, 121)).toBe(false);
  });
});

describe("geo helpers", () => {
  it("measures great-circle distance and offsets a point by metres", () => {
    const origin = [60.17, 24.94] as const;
    const moved = offsetPoint(origin, 300, 400);
    expect(haversineMeters(origin, moved)).toBeGreaterThan(495);
    expect(haversineMeters(origin, moved)).toBeLessThan(505);
    expect(haversineMeters(origin, [65.01, 25.47])).toBeGreaterThan(500_000);
  });
});

describe("transliteration and phonetic matching", () => {
  it("transliterates Ukrainian and Russian spellings of Finnish names close to the Finnish spelling", () => {
    expect(transliterate("Гельсінкі")).toBe("helsinki");
    expect(transliterate("Хельсинки")).toBe("helsinki");
    expect(transliterate("Маннергеймінтіе")).toBe("mannerheimintie");
    expect(transliterate("Хямеенкату")).toBe("hämeenkatu");
    expect(transliterate("Койвукуя")).toBe("koivukuja");
    expect(detectCyrillicScheme("Київ і Львів")).toBe("uk");
    expect(detectCyrillicScheme("объём")).toBe("ru");
  });

  it("collapses double letters, diacritics, w/v, c/k, j/y and g/h so spellings of one name share a key", () => {
    expect(phoneticKey("Mannerheimintie")).toBe(phoneticKey("Маннергеймінтіе"));
    expect(phoneticKey("Hämeenkatu")).toBe(phoneticKey("Hameenkatu"));
    expect(phoneticKey("Hämeenkatu")).toBe(phoneticKey("Хямеенкату"));
    expect(phoneticKey("Kauppakatu")).toBe(phoneticKey("Каупакату"));
    expect(phoneticSimilarity("Kauppakatu", "Kauppakuja")).toBeLessThan(0.78);
    expect(phoneticSimilarity("Kirkkotie", "Kirkkokatu")).toBeLessThan(0.78);
    expect(phoneticSimilarity("Mannerheimintie", "Mannerhemintie")).toBeGreaterThan(0.9);
  });
});

describe("spoken numbers 1-99", () => {
  it("reads Finnish, Swedish, English, Russian and Ukrainian number words, joined or split", () => {
    const value = (...tokens: string[]) => parseSpokenNumber(tokens, 0)?.value;
    expect(value("kaksikymmentä")).toBe(20);
    expect(value("kaksikymmentäkaksi")).toBe(22);
    expect(value("kaksikymmentä", "yksi")).toBe(21);
    expect(value("neljätoista")).toBe(14);
    expect(value("tjugotvå")).toBe(22);
    expect(value("tjugoen")).toBe(21);
    expect(value("sex")).toBe(6);
    expect(value("twenty", "one")).toBe(21);
    expect(value("ninety", "nine")).toBe(99);
    expect(value("двадцать", "пять")).toBe(25);
    expect(value("чотирнадцять")).toBe(14);
    expect(value("двадцять", "п'ять")).toBe(25);
    expect(value("kuusikymmentäkolme")).toBe(63);
    expect(value("hello")).toBeUndefined();
    expect(parseSpokenNumber(["twenty", "one"], 0)?.consumed).toBe(2);
  });
});

describe("Finnish inflection", () => {
  it("removes case endings, including consonant gradation (katu -> kadu-, polku -> polu-)", () => {
    const base = (word: string) => finnishBaseForms(word).map((form) => form.text);
    expect(base("mannerheimintiella")).toContain("mannerheimintie");
    expect(base("mannerheimintielle")).toContain("mannerheimintie");
    expect(base("mannerheimintielta")).toContain("mannerheimintie");
    expect(base("hameenkadulla")).toContain("hameenkatu");
    expect(base("mantypolulla")).toContain("mantypolku");
    expect(base("kauppapuistikolla")).toContain("kauppapuistikko");
    expect(finnishBaseForms("mannerheimintiella")[0].rule).toMatch(/adessive/);
  });
});

describe("address resolver", () => {
  it("resolves an inflected Finnish address with a municipality and explains why", () => {
    const [top] = resolveAddress("Olen Mannerheimintiellä numero 20 Helsingissä");
    expect(top.entry.id).toBe("mannerheimintie@helsinki");
    expect(top.houseNumber).toBe(20);
    expect(top.municipalityMatched).toBe(true);
    expect(top.confidence).toBeGreaterThanOrEqual(resolverSettings.confidentFrom);
    expect(top.needsHumanConfirmation).toBe(true);
    expect(top.reasons.join(" ")).toMatch(/adessive/);
    expect(top.reasons.join(" ")).toMatch(/inside the range/);
  });

  it("reads the other Finnish case endings, '20:ssä' and spoken numbers", () => {
    for (const text of ["Mannerheimintielle 20 Helsinkiin", "Mannerheimintieltä 20 Helsingistä", "Mannerheimintie 20:ssä Helsingissä"]) {
      expect(resolveAddress(text)[0].entry.id).toBe("mannerheimintie@helsinki");
    }
    expect(resolveAddress("Hämeenkatu kaksikymmentä Turussa")[0]).toMatchObject({ houseNumber: 20 });
    expect(resolveAddress("Hämeenkatu kaksikymmentä Turussa")[0].entry.id).toBe("hameenkatu@turku");
  });

  it("knows the Swedish street names and municipality names", () => {
    expect(resolveAddress("Mannerheimvägen 30 i Helsingfors")[0].entry.id).toBe("mannerheimintie@helsinki");
    expect(resolveAddress("Alexandersgatan tjugotre, Åbo")[0]).toMatchObject({ houseNumber: 23 });
    const esplanad = resolveAddress("Esplanadgatan 12, Helsingfors");
    expect(esplanad.map((candidate) => candidate.entry.id).sort()).toEqual(["etelaesplanadi@helsinki", "pohjoisesplanadi@helsinki"]);
    expect(esplanad[0].confidence).toBeLessThan(resolverSettings.confidentFrom);
  });

  it("matches Cyrillic Ukrainian and Russian spellings through transliteration", () => {
    const [uk] = resolveAddress("Маннергеймінтіе 20, Гельсінкі");
    expect(uk.entry.id).toBe("mannerheimintie@helsinki");
    expect(uk.reasons.join(" ")).toMatch(/transliterated \(Ukrainian scheme\)/);
    expect(resolveAddress("Хямеенкату пятнадцать, Турку")[0]).toMatchObject({ houseNumber: 15 });
    expect(resolveAddress("Ми на вулиці Алексіса Ківі, чотирнадцять, у Гельсінкі.")[0].entry.id).toBe("aleksis-kiven-katu@helsinki");
  });

  it("does not guess when the municipality is missing and the street is duplicated", () => {
    const candidates = resolveAddress("Kauppakatu 14");
    expect(candidates).toHaveLength(7);
    expect(new Set(candidates.map((candidate) => candidate.confidence)).size).toBe(1);
    expect(candidates[0].confidence).toBeLessThan(0.2);
    expect(candidates.every((candidate) => !candidate.municipalityMatched)).toBe(true);
    expect(candidates[0].reasons.join(" ")).toMatch(/street exists in 7 municipalities/);
    expect(topCandidates(candidates)).toHaveLength(7);
    expect(resolveDetailed("Kauppakatu 14").ambiguous).toBe(true);
  });

  it("never reaches the confident score without a municipality, an exact street or a house number in range", () => {
    expect(resolveAddress("Aurakatu 12")[0].confidence).toBeLessThanOrEqual(resolverSettings.maxWithoutMunicipality);
    expect(resolveAddress("Aurakatu, Turku")[0].confidence).toBeLessThan(resolverSettings.confidentFrom);
    expect(resolveAddress("Aurakatu 999, Turku")[0].confidence).toBeLessThan(resolverSettings.confidentFrom);
    expect(resolveAddress("Aurakatu 999, Turku")[0].reasons.join(" ")).toMatch(/outside the range/);
    expect(resolveAddress("Aurakadu 12, Turku")[0].confidence).toBeLessThanOrEqual(resolverSettings.maxInexactStreet);
    expect(resolveAddress("Aurakadu 12, Turku")[0].reasons.join(" ")).toMatch(/88% similar/);
    // a municipality matched by sound only is as inexact as a street matched by sound only
    expect(parseSpokenAddress("Aleksanterinkatu 5 Tampreella").municipality?.via).toBe("fuzzy");
    expect(resolveAddress("Aleksanterinkatu 5 Tampreella")[0].confidence).toBeLessThanOrEqual(resolverSettings.maxInexactStreet);
    expect(resolveAddress("Aleksanterinkatu 5 Tampereella")[0].confidence).toBeGreaterThanOrEqual(resolverSettings.confidentFrom);
  });

  it("keeps the street at low confidence when the named municipality has no such street", () => {
    const candidates = resolveAddress("Koulukatu 11 Kemiönsaaressa");
    expect(candidates.length).toBeGreaterThan(1);
    expect(candidates[0].confidence).toBeLessThan(0.2);
    expect(candidates[0].reasons.join(" ")).toMatch(/not in the synthetic gazetteer for Kemiönsaari/);
  });

  it("separates similar street names and finds nothing in text without an address", () => {
    expect(resolveAddress("Kauppakuja 8, Pori")[0].entry.id).toBe("kauppakuja@pori");
    expect(resolveAddress("Kauppakatu 8 Pori")[0].entry.id).toBe("kauppakatu@pori");
    expect(resolveAddress("Kauppakatu 8 Pori")[0].reasons.join(" ")).toMatch(/Similar street name in Pori: Kauppakuja/);
    expect(resolveAddress("Meillä on tulipalo, tulkaa äkkiä")).toEqual([]);
    expect(resolveAddress("")).toEqual([]);
    expect(resolveAddress("العنوان شارع مانرهايم 20")).toEqual([]);
  });

  it("does not take a phone number or an age for a house number, and does not take a street name for a municipality", () => {
    const [phone] = resolveAddress("Satamakatu, soitan numerosta 040 555 0112, Turku");
    expect(phone.houseNumber).toBeNull();
    expect(resolveAddress("Turuntie 40 Kauniaisissa")[0].entry.id).toBe("turuntie@kauniainen");
    expect(resolveAddress("Porintie 12, Tampere")[0].entry.id).toBe("porintie@tampere");
    expect(parseSpokenAddress("Hämeenkatu 19 Turussa tai Porissa").ignoredMunicipalities).toHaveLength(1);
  });

  it("truncates very long input instead of grinding on it", () => {
    const started = performance.now();
    expect(resolveAddress(`${"Kauppakatu ".repeat(5000)}14`)).toBeDefined();
    expect(performance.now() - started).toBeLessThan(2000);
    expect(MAX_UTTERANCE_CHARS).toBeLessThanOrEqual(2000);
  });
});

describe("handset position check", () => {
  const mannerheim = resolveAddress("Mannerheimintie 20, Helsinki");
  const here = (eastMeters: number) => {
    const [lat, lon] = offsetPoint(mannerheim[0].entry.position, eastMeters, 0);
    return { lat, lon, accuracyMeters: 40 };
  };

  it("reports distance and the three verdicts with their thresholds", () => {
    const near = compareWithHandset(mannerheim, here(120))[0];
    expect(near.verdict).toBe("agrees");
    expect(near.label).toBe("agrees (<= 300 m)");
    expect(near.distanceMeters).toBeGreaterThan(110);
    expect(compareWithHandset(mannerheim, here(1200))[0]).toMatchObject({ verdict: "unclear", label: "unclear (300 m - 3 km)" });
    const far = compareWithHandset(mannerheim, { lat: 62.8924, lon: 27.677 })[0];
    expect(far).toMatchObject({ verdict: "conflict", label: "conflict (> 3 km)" });
    expect(far.distanceMeters).toBeGreaterThan(300_000);
  });

  it("accepts editable thresholds", () => {
    const strict = compareWithHandset(mannerheim, here(120), { agreeMeters: 50, conflictMeters: 200 });
    expect(strict[0].verdict).toBe("unclear");
    expect(strict[0].label).toBe("unclear (50 m - 200 m)");
    expect(defaultHandsetThresholds).toEqual({ agreeMeters: 300, conflictMeters: 3000 });
  });

  it("summarises agreement, conflict and a handset that singles out one of several equal candidates", () => {
    expect(handsetOverview(compareWithHandset(mannerheim, here(50))).status).toBe("agrees");
    expect(handsetOverview(compareWithHandset(mannerheim, { lat: 62.8924, lon: 27.677 })).status).toBe("conflict");
    expect(handsetOverview(compareWithHandset(mannerheim, here(1200))).status).toBe("unclear");
    expect(handsetOverview([]).status).toBe("no-candidates");

    const kauppakatu = resolveAddress("Kauppakatu 14");
    const oulu = kauppakatu.find((candidate) => candidate.entry.municipalityId === "oulu");
    if (!oulu) throw new Error("expected an Oulu candidate");
    const overview = handsetOverview(compareWithHandset(kauppakatu, { lat: oulu.entry.position[0], lon: oulu.entry.position[1] + 0.001 }));
    expect(overview.status).toBe("agrees");
    expect(overview.resolvesAmbiguity).toBe(true);
    expect(kauppakatu[overview.supportedIndex ?? 0].entry.municipalityId).toBe("oulu");
    expect(overview.agreeingCount).toBe(1);

    // two equally likely streets only 100 m apart: the handset cannot tell them apart
    const esplanadi = resolveAddress("Esplanadgatan 12, Helsingfors");
    const northern = esplanadi.find((candidate) => candidate.entry.id === "pohjoisesplanadi@helsinki");
    if (!northern) throw new Error("expected the northern esplanade");
    const both = handsetOverview(compareWithHandset(esplanadi, { lat: northern.entry.position[0], lon: northern.entry.position[1] }));
    expect(both).toMatchObject({ status: "agrees", agreeingCount: 2, resolvesAmbiguity: false });
  });
});

describe("measured evaluation of the resolver", () => {
  const evaluation = evaluateResolver();

  it("uses a labelled set of at least 80 utterances in five languages, split into a tuned and a held-out half", () => {
    expect(addressEvalSet.length).toBeGreaterThanOrEqual(80);
    expect(tunedUtterances.length).toBeGreaterThanOrEqual(40);
    expect(heldOutUtterances.length).toBeGreaterThanOrEqual(40);
    expect(new Set(addressEvalSet.map((item) => item.lang))).toEqual(new Set(["fi", "sv", "en", "ru", "uk"]));
    expect(new Set(addressEvalSet.map((item) => item.id)).size).toBe(addressEvalSet.length);
    const kinds = new Set(addressEvalSet.flatMap((item) => item.kinds));
    for (const kind of ["inflected", "duplicate", "typo", "number-words", "cyrillic", "no-address", "swedish-name"] as const) expect(kinds.has(kind)).toBe(true);
    for (const item of [...addressEvalSet, ...outOfScopeUtterances]) for (const id of item.gold) expect(() => entryById(id)).not.toThrow();
    expect(addressEvalSet.some((item) => item.gold.length > 1)).toBe(true);
    expect(addressEvalSet.some((item) => item.gold.length === 0)).toBe(true);
  });

  it("reports top-1, top-3, ambiguity, false-confidence and no-address handling with Wilson intervals", () => {
    for (const metrics of [evaluation.tuned, evaluation.heldOut, evaluation.all]) {
      for (const proportion of [metrics.top1, metrics.top3, metrics.ambiguous, metrics.noAddress, metrics.falseConfident]) {
        expect(proportion.low).toBeLessThanOrEqual(proportion.value + 1e-9);
        expect(proportion.high + 1e-9).toBeGreaterThanOrEqual(proportion.value);
        expect(proportion.total).toBeGreaterThan(0);
      }
      expect(metrics.top3.successes).toBeGreaterThanOrEqual(metrics.top1.successes);
    }
    expect(evaluation.all.utterances).toBe(addressEvalSet.length);
    expect(evaluation.tuned.utterances + evaluation.heldOut.utterances).toBe(evaluation.all.utterances);
  });

  it("holds up on the held-out half and rarely sounds confident when wrong", () => {
    expect(evaluation.heldOut.top1.value).toBeGreaterThanOrEqual(0.9);
    expect(evaluation.heldOut.top3.value).toBeGreaterThanOrEqual(evaluation.heldOut.top1.value);
    expect(evaluation.heldOut.ambiguous.value).toBeGreaterThanOrEqual(0.8);
    expect(evaluation.all.falseConfident.value).toBeLessThanOrEqual(0.05);
    expect(evaluation.medianResolveMicros).toBeGreaterThan(0);
  });

  it("reports the known limitations separately and shows the digit-by-digit failure honestly", () => {
    expect(evaluation.outOfScope.utterances).toBe(outOfScopeUtterances.length);
    const digitByDigit = evaluation.outOfScopeOutcomes.find((item) => item.utterance.id === "O07");
    expect(digitByDigit?.outcome).toBe("miss");
    expect(evaluation.outOfScope.top1.value).toBeLessThan(1);
  });

  it("degrades gracefully when the street name is garbled with synthetic noise, reproducibly", () => {
    const noise = evaluateNoise({ repetitions: 1 });
    expect(noise.levels.map((level) => level.edits)).toEqual([0, 1, 2, 3, 4]);
    expect(noise.levels[0].top1.value).toBeGreaterThanOrEqual(0.95);
    expect(noise.levels[4].top1.value).toBeLessThan(noise.levels[0].top1.value);
    expect(noise.levels.every((level) => level.falseConfident.value <= 0.05)).toBe(true);
    expect(evaluateNoise({ repetitions: 1 }).levels.map((level) => level.top1.successes)).toEqual(noise.levels.map((level) => level.top1.successes));
  });
});
