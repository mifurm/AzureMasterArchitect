// @vitest-environment node

import { describe, expect, it } from "vitest";
import type { Language, TranscriptLine } from "../../shared/types.js";
import { extractLiveFacts } from "./live-facts.js";

const line = (original: string, language: Language = "English", extra: Partial<TranscriptLine> = {}): TranscriptLine => ({
  id: "source-1", original, language, speaker: "Caller", confidence: 0.96, atSeconds: 1, ...extra
});

describe("bounded source-meaning extraction", () => {
  it.each<[string, Language]>([
    ["No chest pain.", "English"], ["I do not have chest pain.", "English"],
    ["Ei ole rintakipua.", "Finnish"], ["Ei rintakipua.", "Finnish"],
    ["Jag har ingen bröstsmärta.", "Swedish"], ["Jag har inte bröstsmärta.", "Swedish"],
    ["Nie ma bólu w klatce piersiowej.", "Polish"], ["Bez bólu w klatce.", "Polish"], ["Nie boli mnie w klatce piersiowej.", "Polish"]
  ])("retains a denied finding instead of asserting its presence: %s", (text, language) => {
    expect(extractLiveFacts(line(text, language))).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "symptoms", assertion: "absent", value: "Chest pain denied",
        status: "unconfirmed", evidenceText: text, sourceLineId: "source-1" })
    ]));
  });

  it.each<[string, Language]>([
    ["Do you mean chest pain?", "English"], ["Maybe chest pain.", "English"],
    ["Onko rintakipua?", "Finnish"], ["Kanske bröstsmärta.", "Swedish"],
    ["Czy to ból w klatce piersiowej?", "Polish"], ["Chyba ból w klatce piersiowej.", "Polish"], ["Może ból w klatce piersiowej.", "Polish"]
  ])("does not turn a question or qualified finding into a positive assertion: %s", (text, language) => {
    expect(extractLiveFacts(line(text, language)).find(fact => fact.key === "symptoms")?.assertion).toBe("uncertain");
  });

  it.each<[string, Language]>([
    ["Not breathing.", "English"], ["Ei hengitä.", "Finnish"], ["Andas inte.", "Swedish"], ["Nie oddycha.", "Polish"]
  ])("preserves an affirmative abnormal-breathing statement: %s", (text, language) => {
    expect(extractLiveFacts(line(text, language)).find(fact => fact.key === "condition")?.assertion).toBe("present");
  });

  describe("in Polish", () => {
    const polish = (text: string) => extractLiveFacts(line(text, "Polish"));
    const found = (text: string, key: string) => polish(text).find(fact => fact.key === key);

    it("reads the findings of a call in the cases Polish puts them in", () => {
      expect(found("Mój mąż ma silny ból w klatce piersiowej i trudno mu oddychać.", "symptoms")).toMatchObject({ assertion: "present", value: "Chest pain reported" });
      expect(found("Mój mąż ma silny ból w klatce piersiowej i trudno mu oddychać.", "breathing")).toMatchObject({ assertion: "present" });
      for (const text of ["Boli mnie w klatce.", "Ucisk w klatce piersiowej od godziny.", "Od rana mam bóle w klatce piersiowej."]) {
        expect(found(text, "symptoms")?.assertion, text).toBe("present");
      }
      expect(found("Mój przyjaciel zasłabł i nie chce się obudzić.", "collapse")?.assertion).toBe("present");
      expect(found("Mój przyjaciel zasłabł i nie chce się obudzić.", "condition")?.assertion).toBe("present");
      expect(found("Silne krwawienie z ręki.", "bleeding")?.assertion).toBe("present");
      expect(found("W kuchni jest dym i pali się garnek.", "hazards")?.assertion).toBe("present");
    });

    it("keeps 'cannot' apart from 'maybe', which are the same word, and keeps a denial a denial", () => {
      expect(found("On nie może oddychać.", "breathing")?.assertion).toBe("present");
      expect(found("Bez trudności z oddychaniem.", "breathing")?.assertion).toBe("absent");
      expect(found("Nie jest nieprzytomny.", "condition")?.assertion).toBe("absent");
      expect(found("Nie ma pożaru.", "hazards")?.assertion).toBe("absent");
    });

    it("takes a doubt as a doubt where Polish puts a comma after it, for a man and for a woman, and a question without its mark", () => {
      for (const text of [
        "Nie wiem, czy ma ból w klatce piersiowej.",
        "Nie jestem pewien, czy ma ból w klatce piersiowej.",
        "Nie jestem pewna, czy ma ból w klatce piersiowej.",
        "Nie jestem do końca pewien, że to ból w klatce piersiowej.",
        "Nie mam pewności, czy to ból w klatce piersiowej.",
        "Czy to ból w klatce piersiowej"
      ]) {
        expect(found(text, "symptoms")?.assertion, text).toBe("uncertain");
      }
      expect(found("Nie wiem, co robić. Mam ból w klatce piersiowej.", "symptoms")?.assertion).toBe("present");
    });

    it("does not read a stairwell or an unrelated sentence as a finding", () => {
      expect(found("Dym w klatce schodowej.", "symptoms")).toBeUndefined();
      expect(polish("Dzień dobry, dzwonię w sprawie rachunku.")).toEqual([]);
    });

    it("reads the caller's name, number, address and flat", () => {
      const facts = polish("Nazywam się Agnieszka Nowak. Mój numer to 041 555 0187. Jesteśmy przy Hemeenkatu 15 w Tampere, mieszkanie 18.");
      expect(facts.find(fact => fact.key === "caller")?.value).toBe("Agnieszka Nowak");
      expect(facts.find(fact => fact.key === "callback")?.value).toBe("041 555 0187");
      expect(facts.find(fact => fact.key === "location")?.value).toContain("Hemeenkatu 15");
      expect(facts.find(fact => fact.key === "apartment")?.value).toBe("18");
      expect(found("Są dwie osoby, 3 osoby ranne.", "people")?.value).toBe("3");
    });
  });

  it.each(["I work for a clothing brand.", "I installed Firefox."])("does not match another language or a substring: %s", text => {
    expect(extractLiveFacts(line(text)).find(fact => fact.key === "hazards")).toBeUndefined();
  });

  it("retains original-versus-translation disagreement rather than overwriting the source", () => {
    const facts = extractLiveFacts(line("I have chest pain.", "English", {
      translated: "Ei ole rintakipua.", translationLanguage: "Finnish"
    }));
    expect(facts.find(fact => fact.key === "symptoms")).toMatchObject({
      status: "conflict", assertion: "absent", history: [expect.objectContaining({
        assertion: "present", value: "Chest pain reported", sourceLineId: "source-1"
      })]
    });
  });

  it("does not guess an unspecified translation language", () => {
    expect(extractLiveFacts(line("A neutral statement.", "English", { translated: "Rintakipua." }))).toEqual([]);
    expect(extractLiveFacts(line("A neutral statement.", "English", {
      translated: "Rintakipua.", translationLanguage: "Finnish"
    })).find(fact => fact.key === "symptoms")?.assertion).toBe("present");
  });

  it("keeps mixed positive and negative mentions unresolved", () => {
    expect(extractLiveFacts(line("I had chest pain but now no chest pain."))
      .find(fact => fact.key === "symptoms")?.assertion).toBe("uncertain");
  });
});
