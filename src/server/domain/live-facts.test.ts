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
    ["Jag har ingen bröstsmärta.", "Swedish"], ["Jag har inte bröstsmärta.", "Swedish"]
  ])("retains a denied finding instead of asserting its presence: %s", (text, language) => {
    expect(extractLiveFacts(line(text, language))).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "symptoms", assertion: "absent", value: "Chest pain denied",
        status: "unconfirmed", evidenceText: text, sourceLineId: "source-1" })
    ]));
  });

  it.each<[string, Language]>([
    ["Do you mean chest pain?", "English"], ["Maybe chest pain.", "English"],
    ["Onko rintakipua?", "Finnish"], ["Kanske bröstsmärta.", "Swedish"]
  ])("does not turn a question or qualified finding into a positive assertion: %s", (text, language) => {
    expect(extractLiveFacts(line(text, language)).find(fact => fact.key === "symptoms")?.assertion).toBe("uncertain");
  });

  it.each<[string, Language]>([
    ["Not breathing.", "English"], ["Ei hengitä.", "Finnish"], ["Andas inte.", "Swedish"]
  ])("preserves an affirmative abnormal-breathing statement: %s", (text, language) => {
    expect(extractLiveFacts(line(text, language)).find(fact => fact.key === "condition")?.assertion).toBe("present");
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
