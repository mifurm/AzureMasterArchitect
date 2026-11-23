import { describe, expect, it } from "vitest";
import { messages } from "./messages";
import { translate } from "./i18n";
import { automatedActors, humanRoles } from "./roles";
import { scenarios } from "../server/data/scenarios";
import { StoreUnavailableError } from "../server/data/resilient-store";

describe("interface localization", () => {
  it("provides nonempty Finnish and Swedish text with matching interpolation placeholders", () => {
    for (const [english, translations] of Object.entries(messages)) {
      const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
      expect(translations).toHaveLength(2);
      for (const translated of translations) {
        expect(translated.trim(), english).not.toBe("");
        expect(placeholders(translated), english).toEqual(placeholders(english));
      }
    }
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

  it("interpolates translated labels while retaining English as the default catalog", () => {
    expect(translate("en", "Simulate {role}", { role: "Operator" })).toBe("Simulate Operator");
    expect(translate("fi", "Simulate {role}", { role: "Päivystäjä" }))
      .toBe("Simuloi roolia: Päivystäjä");
    expect(translate("sv", "Approve unit")).toBe("Godkänn enhet");
    expect(() => translate("fi", "Simulate {role}")).toThrow("Missing translation value: role");
  });
});
