import { describe, expect, it } from "vitest";
import { messages } from "./messages";
import { interfaceLanguages, localise, translate } from "./i18n";
import { polishMessages, polishParts } from "./messages-pl";
import { automatedActors, humanRoles } from "./roles";
import { shiftTemplates } from "./operator/shift/model";
import { scenarios } from "../server/data/scenarios";
import { StoreUnavailableError } from "../server/data/resilient-store";

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe("interface localization", () => {
  it("provides nonempty Finnish and Swedish text with matching interpolation placeholders", () => {
    for (const [english, translations] of Object.entries(messages)) {
      expect(translations).toHaveLength(2);
      for (const translated of translations) {
        expect(translated.trim(), english).not.toBe("");
        expect(placeholders(translated), english).toEqual(placeholders(english));
      }
    }
  });

  it("provides Polish text for every key and for nothing else, with the placeholders of the English", () => {
    const keys = Object.keys(messages).sort();
    const polishKeys = Object.keys(polishMessages).sort();
    expect(keys.filter(key => !Object.hasOwn(polishMessages, key)), "missing in Polish").toEqual([]);
    expect(polishKeys.filter(key => !Object.hasOwn(messages, key)), "in Polish but not in the catalogue").toEqual([]);
    for (const [english, polish] of Object.entries(polishMessages)) {
      expect(polish.trim(), english).not.toBe("");
      expect(polish, english).toBe(polish.trim());
      expect(placeholders(polish), english).toEqual(placeholders(english));
    }
  });

  it("defines each Polish key in one file only, and leaves English text in the Polish only where it is a name or a loan word", () => {
    const owner = new Map<string, string>();
    const twice: string[] = [];
    for (const [file, entries] of Object.entries(polishParts)) {
      for (const key of Object.keys(entries)) {
        if (owner.has(key)) twice.push(`${key}: ${owner.get(key)} and ${file}`);
        owner.set(key, file);
      }
    }
    expect(twice).toEqual([]);
    // Names, places, units and loan words are the same in Polish; a whole sentence that is, was not translated.
    const untranslated = Object.entries(polishMessages).filter(([english, polish]) => polish === english && /\p{L}{3,}(?:\s+\p{L}+){3,}/u.test(english));
    expect(untranslated.map(([english]) => english)).toEqual([]);
  });

  it("lists every interface language once for the pickers, each with its own name", () => {
    expect(interfaceLanguages.map(item => item.id).sort()).toEqual(["en", "fi", "pl", "sv"]);
    expect(interfaceLanguages.find(item => item.id === "pl")).toMatchObject({ label: "PL", name: "Polski", english: "Polish" });
    for (const item of interfaceLanguages) expect(Object.hasOwn(messages, item.english) || item.english === "English", item.english).toBe(true);
  });

  it("covers every role and agent description and scenario catalog label", () => {
    const labels = [
      ...humanRoles.flatMap((role) => [
        role.label, role.organization, role.summary,
        ...role.responsibilities, ...role.permissions
      ]),
      ...automatedActors.flatMap((actor) => [
        actor.actor, actor.summary, actor.boundary, ...actor.inputs, ...actor.outputs
      ]),
      ...scenarios.flatMap((scenario) => [scenario.shortTitle, scenario.title, scenario.description])
    ];
    for (const label of labels) expect(Object.hasOwn(messages, label), label).toBe(true);
  });

  it("translates the message the server sends when saved-call storage is unavailable", () => {
    expect(Object.hasOwn(messages, new StoreUnavailableError(5).message)).toBe(true);
  });

  it("translates the name of every call on the instructor's list, in Polish too", () => {
    for (const template of shiftTemplates) {
      expect(template.label, template.scenarioId).toBeDefined();
      expect(Object.hasOwn(messages, template.label!), template.label).toBe(true);
      expect(Object.hasOwn(polishMessages, template.label!), template.label).toBe(true);
    }
  });

  it("interpolates translated labels while retaining English as the default catalog", () => {
    expect(translate("en", "Simulate {role}", { role: "Operator" })).toBe("Simulate Operator");
    expect(translate("fi", "Simulate {role}", { role: "Päivystäjä" }))
      .toBe("Simuloi roolia: Päivystäjä");
    expect(translate("sv", "Approve unit")).toBe("Godkänn enhet");
    expect(() => translate("fi", "Simulate {role}")).toThrow("Missing translation value: role");
  });

  it("translates into Polish by key, by run-time sentence shape, and leaves what it does not know as recorded", () => {
    expect(translate("pl", "Simulate {role}", { role: "Operator" })).toBe("Symuluj rolę: Operator");
    expect(translate("pl", "Approve unit")).toBe("Zatwierdź jednostkę");
    expect(() => translate("pl", "Simulate {role}")).toThrow("Missing translation value: role");
    expect(localise("pl", "Polish")).toBe("Polski");
    expect(localise("pl", "MED-214 approved by human operator")).toBe("Decyzją człowieka (rola: operator) zatwierdzono MED-214");
    expect(localise("pl", "Something only the caller said")).toBe("Something only the caller said");
    expect(localise("en", "Polish")).toBe("Polish");
  });
});
