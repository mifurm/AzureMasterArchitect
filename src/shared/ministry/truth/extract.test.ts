// @vitest-environment node

import { describe, expect, it } from "vitest";
import { generateCorpus } from "./corpus.js";
import {
  extractEntities, finnishStreetBase, foldText, isPlausibleMobileNumber, normaliseAddress, normaliseAge,
  normalisePhone, normaliseStreet, toAsciiDigits
} from "./extract.js";
import { corpusLanguages, type CorpusLang, type EntityKind } from "./types.js";

const valueOf = (text: string, lang: CorpusLang, kind: EntityKind): string | undefined =>
  extractEntities(text, lang).find((entity) => entity.kind === kind)?.value;

describe("normalisation helpers", () => {
  it("folds case, diacritics and script variants", () => {
    expect(foldText("Mannerheimintiellä")).toBe("mannerheimintiella");
    expect(foldText("Åbo")).toBe("abo");
    expect(foldText("Ребёнок й")).toBe("ребенок и");
    expect(foldText("أمي فاقدة الوعى")).toBe("امي فاقده الوعي");
    expect(foldText("can't")).toBe("cant");
  });

  it("reduces every phone format to one digits-only international value", () => {
    expect(normalisePhone("040 555 0112")).toBe("358405550112");
    expect(normalisePhone("+358 40 555 0112")).toBe("358405550112");
    expect(normalisePhone("0405550112")).toBe("358405550112");
    expect(normalisePhone("00358 40 555 0112")).toBe("358405550112");
    expect(normalisePhone("٠٤٠ ٥٥٥ ٠١١٢")).toBe("358405550112");
    expect(toAsciiDigits("۱۲۳")).toBe("123");
  });

  it("validates Finnish mobile numbers only", () => {
    expect(isPlausibleMobileNumber("358405550112")).toBe(true);
    expect(isPlausibleMobileNumber("35840555011")).toBe(false);
    expect(isPlausibleMobileNumber("3584055501123")).toBe(false);
    expect(isPlausibleMobileNumber("358905550112")).toBe(false);
  });

  it("removes Finnish case endings from street names", () => {
    expect(finnishStreetBase("mannerheimintiella")).toBe("mannerheimintie");
    expect(finnishStreetBase("aurakadulla")).toBe("aurakatu");
    expect(finnishStreetBase("mantypolulla")).toBe("mantypolku");
    expect(finnishStreetBase("koivukujalla")).toBe("koivukuja");
    expect(finnishStreetBase("aurakatu")).toBe("aurakatu");
    expect(normaliseStreet("Aleksanterinkadulla", "fi")).toBe("aleksanterinkatu");
    expect(normaliseStreet("Auragatan", "sv")).toBe("auragatan");
  });

  it("builds a canonical address and age", () => {
    expect(normaliseAddress("aurakatu", "012", "turku")).toBe("aurakatu 12, turku");
    expect(normaliseAddress("aurakatu", 12)).toBe("aurakatu 12");
    expect(normaliseAge("058")).toBe("58");
  });
});

describe("Finnish", () => {
  it("extracts phone and age from clean text", () => {
    const entities = extractEntities("Numeroni on 040 555 0112. Hän on 58-vuotias.", "fi");
    expect(entities.map((entity) => [entity.kind, entity.value, entity.span])).toEqual([
      ["phone", "358405550112", "040 555 0112"],
      ["age", "58", "58-vuotias"]
    ]);
    expect(valueOf("Puhelinnumeroni on +358 40 555 0112, ja hän on 7 vuotta vanha.", "fi", "age")).toBe("7");
  });

  it("extracts a phone number whose digits were merged", () => {
    expect(valueOf("numeroni on 0405550112", "fi", "phone")).toBe("358405550112");
    expect(valueOf("numeroni on 040 5550112", "fi", "phone")).toBe("358405550112");
  });

  it("is tolerant of Finnish case endings in street and municipality", () => {
    const [address] = extractEntities("Olen Mannerheimintiellä numero 20 Helsingissä.", "fi");
    expect(address).toMatchObject({
      kind: "address", value: "mannerheimintie 20, helsinki", plausible: true,
      span: "Mannerheimintiellä numero 20 Helsingissä"
    });
    expect(valueOf("Osoite on Aurakatu 12, Turku.", "fi", "address")).toBe("aurakatu 12, turku");
    expect(valueOf("Olen Hämeenkadulla numero 5 Tampereella.", "fi", "address")).toBe("hameenkatu 5, tampere");
    expect(valueOf("Olen osoitteessa Mäntypolku 3, Rovaniemi.", "fi", "address")).toBe("mantypolku 3, rovaniemi");
  });

  it("maps symptom keywords to incident classes", () => {
    expect(valueOf("Minulla on kova rintakipu ja käsi puutuu.", "fi", "incident")).toBe("chest-pain");
    expect(valueOf("Hän ei hengitä.", "fi", "incident")).toBe("not-breathing");
    expect(valueOf("Mummo kaatui portaissa.", "fi", "incident")).toBe("fall");
  });

  it("returns nothing for text without critical entities", () => {
    expect(extractEntities("Hei, tarvitsen apua.", "fi")).toEqual([]);
  });
});

describe("Swedish", () => {
  it("handles Swedish street forms and the Swedish municipality names", () => {
    expect(valueOf("Jag är på Auragatan 12, Åbo.", "sv", "address")).toBe("auragatan 12, turku");
    expect(valueOf("Adressen är Mannerheimvägen 20 i Helsingfors.", "sv", "address")).toBe("mannerheimvagen 20, helsinki");
    expect(valueOf("Vi är vid Alexandersgatan nummer 7 i Tammerfors.", "sv", "address")).toBe("alexandersgatan 7, tampere");
  });

  it("extracts age, phone and incident", () => {
    expect(valueOf("Mitt nummer är 050 555 0134. Patienten är 64 år gammal.", "sv", "age")).toBe("64");
    expect(valueOf("Mitt nummer är 050 555 0134. Patienten är 64 år gammal.", "sv", "phone")).toBe("358505550134");
    expect(valueOf("Det brinner i lägenheten.", "sv", "incident")).toBe("fire");
    expect(valueOf("Hon har en kraftig blödning.", "sv", "incident")).toBe("severe-bleeding");
  });
});

describe("English", () => {
  it("extracts address, phone, age and incident", () => {
    expect(valueOf("I'm at Aurakatu 12 in Turku.", "en", "address")).toBe("aurakatu 12, turku");
    expect(valueOf("We are at Koulukatu number 9, Oulu.", "en", "address")).toBe("koulukatu 9, oulu");
    expect(valueOf("You can call me on +358 44 555 0123. She is 71 years old.", "en", "phone")).toBe("358445550123");
    expect(valueOf("You can call me on +358 44 555 0123. She is 71 years old.", "en", "age")).toBe("71");
    expect(valueOf("The 8 year old has stopped breathing.", "en", "age")).toBe("8");
    expect(valueOf("The baby has stopped breathing.", "en", "incident")).toBe("not-breathing");
    expect(valueOf("My father has crushing chest pain.", "en", "incident")).toBe("chest-pain");
  });
});

describe("Russian", () => {
  it("extracts from Cyrillic text with Russian numerals agreement", () => {
    expect(valueOf("Мы находимся на улице Ауракату, дом 12, в Турку.", "ru", "address")).toBe("ауракату 12, turku");
    expect(valueOf("Мой номер +358 40 555 1112. Пациенту 22 года.", "ru", "phone")).toBe("358405551112");
    expect(valueOf("Мой номер +358 40 555 1112. Пациенту 22 года.", "ru", "age")).toBe("22");
    expect(valueOf("Мне 58 лет, мой номер 040 555 0112.", "ru", "age")).toBe("58");
    expect(valueOf("Ребёнок не дышит, помогите!", "ru", "incident")).toBe("not-breathing");
    expect(valueOf("В квартире пожар, много дыма.", "ru", "incident")).toBe("fire");
  });
});

describe("Ukrainian", () => {
  it("extracts from Ukrainian text", () => {
    expect(valueOf("Ми на вулиці Гямеенкату, 14, у Гельсінкі.", "uk", "address")).toBe("гямеенкату 14, helsinki");
    expect(valueOf("Номер телефону 040 555 0199. Йому 61 рік.", "uk", "age")).toBe("61");
    expect(valueOf("Номер телефону 040 555 0199. Йому 61 рік.", "uk", "phone")).toBe("358405550199");
    expect(valueOf("Чоловік без свідомості і не реагує.", "uk", "incident")).toBe("unconscious");
    expect(valueOf("Сталася аварія, зіткнулися дві машини.", "uk", "incident")).toBe("traffic-accident");
  });
});

describe("Arabic", () => {
  it("extracts from Arabic text, including Arabic-Indic digits", () => {
    expect(valueOf("العنوان شارع أوراكاتو رقم 12 في توركو.", "ar", "address")).toBe("اوراكاتو 12, turku");
    expect(valueOf("رقمي ٠٤٠ ٥٥٥ ٠١١٢. عمر المريض ٥٨ سنة.", "ar", "phone")).toBe("358405550112");
    expect(valueOf("رقمي ٠٤٠ ٥٥٥ ٠١١٢. عمر المريض ٥٨ سنة.", "ar", "age")).toBe("58");
    expect(valueOf("الرجل فاقد الوعي ولا يستجيب.", "ar", "incident")).toBe("unconscious");
    expect(valueOf("وقع حادث سير أمام المبنى.", "ar", "incident")).toBe("traffic-accident");
  });
});

describe("failure behaviour the safety design relies on", () => {
  it("marks a phone number with a missing digit group as implausible", () => {
    const [phone] = extractEntities("numeroni on 040 0112", "fi");
    expect(phone).toMatchObject({ kind: "phone", plausible: false });
    expect(phone.issue).toContain("not a Finnish mobile number");
  });

  it("marks an address without municipality as incomplete", () => {
    const [address] = extractEntities("Osoite on Aurakatu 12.", "fi");
    expect(address).toMatchObject({ kind: "address", value: "aurakatu 12", plausible: false, issue: "Municipality missing" });
  });

  it("does not treat filler words as street names", () => {
    expect(extractEntities("Osoite on 12 Turku", "fi")).toEqual([]);
    expect(extractEntities("I'm at 12 in Turku", "en")).toEqual([]);
  });

  it("flags an age outside a human range as implausible", () => {
    expect(extractEntities("The patient is 190 years old", "en")[0]).toMatchObject({ kind: "age", plausible: false });
  });

  it("keeps a run-on age out of the phone number", () => {
    const entities = extractEntities("numeroni on 040 555 0112 58 vuotias", "fi");
    expect(entities.find((entity) => entity.kind === "age")?.value).toBe("58");
    expect(entities.find((entity) => entity.kind === "phone")?.value).toBe("358405550112");
  });

  it("returns entities in reading order", () => {
    const starts = extractEntities("Hän on 58-vuotias ja numeroni on 040 555 0112.", "fi").map((entity) => entity.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
});

describe("clean synthetic corpus round trip", () => {
  const corpus = generateCorpus({ seed: 20261121, callsPerLanguage: 140 });

  for (const lang of corpusLanguages) {
    it(`recovers every ground-truth entity of ${lang} from the reference text`, () => {
      const calls = corpus.filter((call) => call.lang === lang);
      expect(calls).toHaveLength(140);
      for (const call of calls) {
        for (const utterance of call.utterances) {
          const extracted = extractEntities(utterance.reference, lang);
          expect(extracted.map((entity) => entity.kind).sort(), utterance.reference)
            .toEqual(utterance.entities.map((entity) => entity.kind).sort());
          for (const truth of utterance.entities) {
            const match = extracted.find((entity) => entity.kind === truth.kind);
            expect(match?.value, `${utterance.reference} -> ${truth.kind}`).toBe(truth.value);
            expect(match?.plausible, utterance.reference).toBe(true);
            if (truth.kind !== "incident") expect(match?.span, utterance.reference).toBe(truth.span);
          }
        }
      }
    });
  }
});
