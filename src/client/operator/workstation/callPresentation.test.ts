import { describe, expect, it } from "vitest";
import type { TranscriptLine } from "../../../shared/types";
import { buildCallView } from "../shift/callView";
import { shiftTemplates, type ShiftCall } from "../shift/model";
import { answeredPlace, auditDetailText, readingOf, spokenAddress, townOf, translationTarget, waitingTitle } from "./callPresentation";

const call = (overrides: Partial<ShiftCall["template"]> = {}): ShiftCall => ({
  id: "call-1", sequence: 1, state: "active", arrivedAt: 0,
  template: { ...shiftTemplates[0], ...overrides }
});

const line = (extra: Partial<TranscriptLine>): TranscriptLine => ({
  id: "l1", atSeconds: 0, speaker: "Caller", original: "Rintaani sattuu", confidence: 0.9, language: "Finnish", ...extra
});

const viewWith = (template: Partial<ShiftCall["template"]>, lines: TranscriptLine[]) => {
  const view = buildCallView(call(template), undefined);
  return { ...view, transcript: lines };
};

describe("call presentation", () => {
  const same = (text: string) => text;
  const finnish = (text: string) => ({ "I am at the old church; there has been an accident.": "Olen vanhan kirkon luona; täällä on tapahtunut onnettomuus." })[text] ?? text;
  const russian = line({ language: "Russian", original: "Я у старой церкви, здесь произошла авария.", translated: "I am at the old church; there has been an accident." });

  it("names the language a call is translated into from the screen and the catalogue", () => {
    expect(translationTarget(viewWith({ language: "English" }, []), "en", same)).toBeUndefined();
    expect(translationTarget(viewWith({ language: "Finnish" }, []), "en", same)).toBe("English");
    expect(translationTarget(viewWith({ language: "Swedish" }, []), "sv", same)).toBeUndefined();
    // On a Finnish screen a Russian call is translated into Finnish where the catalogue has the line, and into English where it has not.
    expect(translationTarget(viewWith({ language: "Russian" }, [russian]), "fi", finnish)).toBe("Finnish");
    expect(translationTarget(viewWith({ language: "Russian" }, [russian]), "fi", same)).toBe("English");
    expect(translationTarget(viewWith({ language: "Russian" }, []), "fi", same)).toBe("Finnish");
  });

  it("reads a line in the language of the screen when it can, and says which language that is", () => {
    expect(readingOf(russian, "en", same)).toEqual({ text: "I am at the old church; there has been an accident.", translated: true, target: "en" });
    expect(readingOf(russian, "fi", finnish)).toEqual({ text: "Olen vanhan kirkon luona; täällä on tapahtunut onnettomuus.", translated: true, target: "fi" });
    expect(readingOf(russian, "fi", same)).toMatchObject({ translated: true, target: "en" });
    // The speaker's own language needs no translation, and an English caller on a Finnish screen is read in Finnish.
    expect(readingOf(line({}), "fi", same)).toEqual({ text: "Rintaani sattuu", translated: false });
    expect(readingOf(line({ language: "English", original: "I am at the old church; there has been an accident.", translated: undefined }), "fi", finnish))
      .toEqual({ text: "Olen vanhan kirkon luona; täällä on tapahtunut onnettomuus.", translated: true, target: "fi" });
    expect(readingOf(line({ language: "English", original: "Hello", translated: undefined }), "en", same)).toEqual({ text: "Hello", translated: false });
  });

  it("reads a Polish caller as said on a Polish screen, and in the language of the screen anywhere else", () => {
    const polish = line({ language: "Polish", original: "Jestem na dworcu kolejowym.", translated: "I am at the railway station." });
    const inFinnish = (text: string) => ({ "I am at the railway station.": "Olen rautatieasemalla." })[text] ?? text;
    expect(readingOf(polish, "pl", same)).toEqual({ text: "Jestem na dworcu kolejowym.", translated: false });
    expect(readingOf(polish, "en", same)).toEqual({ text: "I am at the railway station.", translated: true, target: "en" });
    expect(readingOf(polish, "fi", inFinnish)).toEqual({ text: "Olen rautatieasemalla.", translated: true, target: "fi" });
    // A Finnish caller on a Polish screen is read in Polish where the catalogue has the line, and in English where it has not.
    const finnishCaller = line({ translated: "My chest hurts badly." });
    expect(readingOf(finnishCaller, "pl", text => text === "My chest hurts badly." ? "Bardzo boli mnie w klatce piersiowej." : text))
      .toEqual({ text: "Bardzo boli mnie w klatce piersiowej.", translated: true, target: "pl" });
    expect(readingOf(finnishCaller, "pl", same)).toMatchObject({ translated: true, target: "en" });
    // No translation is named for a Polish call on a Polish screen, and Polish is the target of a Finnish one.
    expect(translationTarget(viewWith({ language: "Polish" }, [polish]), "pl", same)).toBeUndefined();
    expect(translationTarget(viewWith({ language: "Polish" }, [polish]), "fi", inFinnish)).toBe("Finnish");
    expect(translationTarget(viewWith({ language: "Finnish" }, [finnishCaller]), "pl", () => "Bardzo boli mnie w klatce piersiowej.")).toBe("Polish");
  });

  it("shows the number of a voice call and the channel of the others in the queue", () => {
    expect(waitingTitle(call({ channel: "voice", number: "+358 40 555 0112" }))).toBe("+358 40 555 0112");
    expect(waitingTitle(call({ channel: "ecall" }))).toBe("eCall · vehicle");
    expect(waitingTitle(call({ channel: "text" }))).toBe("112 text message");
    expect(waitingTitle(call({ channel: "app" }))).toBe("112 Suomi app");
  });

  it("takes the town from the last part of an address", () => {
    expect(townOf("Mannerheimintie 20, 00100 Helsinki")).toBe("Helsinki");
    expect(townOf("Storgatan 4, Vaasa")).toBe("Vaasa");
    expect(townOf(undefined)).toBeUndefined();
    expect(answeredPlace(buildCallView(call(), undefined))).toBeUndefined();
  });

  it("says an address as it is said: the town and the flat stay, the postcode goes, and a caption can keep the first parts", () => {
    expect(spokenAddress("Mannerheimintie 20, 00100 Helsinki, apartment 18")).toBe("Mannerheimintie 20, Helsinki, apartment 18");
    expect(spokenAddress("Old Church, Helsinki")).toBe("Old Church, Helsinki");
    expect(spokenAddress("Mannerheimintie 20, 00100 Helsinki, apartment 18", 2)).toBe("Mannerheimintie 20, Helsinki");
    expect(spokenAddress("")).toBe("");
  });

  it("names a fact by its label in an audit detail, and leaves every other detail as recorded", () => {
    const labels = new Map([["symptom", "Associated symptom"]]);
    const same = (text: string) => text;
    const detail = (key: string) => `${key}: "Difficulty breathing" → "Difficulty breathing" confirmed by operator.`;
    expect(auditDetailText({ action: "Fact explicitly confirmed", detail: detail("symptom") }, labels, same)).toBe(detail("Associated symptom"));
    expect(auditDetailText({ action: "Fact explicitly confirmed", detail: detail("unlisted") }, labels, same)).toBe(detail("unlisted"));
    expect(auditDetailText({ action: "Incident record field updated", detail: detail("symptom") }, labels, same)).toBe(detail("symptom"));
  });

  it("names a record field by its label in a record-edit detail, and leaves a field the record does not have", () => {
    const same = (text: string) => text;
    const edit = (key: string) => `${key}: "Not confirmed" → "Hallway, second floor". Previous source references retained; human review required.`;
    const labels = new Map<string, string>();
    expect(auditDetailText({ action: "Incident record field updated", detail: edit("people") }, labels, same)).toBe(edit("People"));
    expect(auditDetailText({ action: "Incident record field updated", detail: edit("response") }, labels, same)).toBe(edit("Response"));
    expect(auditDetailText({ action: "Incident record field updated", detail: edit("unlisted") }, labels, same)).toBe(edit("unlisted"));
    expect(auditDetailText({ action: "Operator note added", detail: edit("people") }, labels, same)).toBe(edit("people"));
  });
});
