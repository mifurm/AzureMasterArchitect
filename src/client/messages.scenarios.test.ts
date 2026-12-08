// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scenarios } from "../server/data/scenarios";
import { messages } from "./messages";
import { polishMessages } from "./messages-pl";

/** The twelve scenarios the shift plays (the six original ones, the four Polish ones and the two road-accident ones); the eCall contact reuses one of them. */
const shiftScenarios = [
  "fi-chest-pain", "sv-fall", "en-non-urgent", "ru-ambiguous-location", "en-hidden-emergency", "fi-correction",
  "pl-chest-pain", "pl-ambiguous-location", "pl-correction", "pl-hidden-emergency",
  "en-road-accident", "uk-road-accident"
];

/** Names, addresses, numbers, identifiers and international abbreviations read the same in every language. */
const neutral = new Set([
  "Mannerheimintie 20, Helsinki", "Mannerheimintie 20, 00100 Helsinki", "Mannerheimintie 20, 00100 Helsinki, apartment 8",
  "Mannerheimintie 20, 00100 Helsinki, apartment 18", "Aurakatu 12, Turku", "Aurakatu 12, 20100 Turku",
  "Hämeenkatu 15, Tampere", "Hämeenkatu 15, 33100 Tampere", "Hämeentie 38, Helsinki", "Hämeentie 38, 00530 Helsinki",
  "Elina Korhonen", "+358 40 555 0112", "Agnieszka Nowak", "+358 41 555 0187", "Sarah Mitchell", "+358 40 555 0151",
  "Oksana Melnyk", "+358 41 555 0152", "18",
  "INC-DRAFT-2401", "INC-DRAFT-2402", "CONTACT-2403", "INC-DRAFT-2404", "INC-DRAFT-2405", "INC-DRAFT-2406", "ALS", "BLS"
]);

/** What the operator reads from the scenario data, as the workstation shows it (the playback step labels are not shown). */
const shownStrings = (): Set<string> => {
  const found = new Set<string>();
  const add = (text: unknown) => { if (typeof text === "string" && text.trim()) found.add(text); };
  for (const id of shiftScenarios) {
    const scenario = scenarios.find(item => item.id === id)!;
    add(scenario.shortTitle);
    for (const step of scenario.steps) {
      // Whoever speaks, each line is read in the language of the screen from its English reading.
      step.transcript?.forEach(line => add(line.language === "English" ? line.original : line.translated));
      step.locations?.forEach(location => add(location.label));
      step.facts?.forEach(fact => { add(fact.label); add(fact.value); });
      step.guidance?.forEach(item => {
        add(item.question);
        add(item.rationale);
        // The workstation names the check, not the whole citation: "… §3.1 — Primary consciousness check (not …)".
        add(/§\s?[\d.]+\s*[—–-]\s*([^(]+)/.exec(item.citation)?.[1].trim());
      });
      step.locations?.forEach(location => add(location.source));
      step.resources?.forEach(unit => { add(unit.reason); unit.capabilities.forEach(add); });
      add(step.warning);
      if (step.record) {
        step.record.unconfirmedFields?.forEach(add);
        for (const [field, value] of Object.entries(step.record)) {
          if (field === "classification" && typeof value === "string") value.split("/").forEach(part => add(part.trim()));
          else if (field !== "id" && field !== "status") add(value);
        }
      }
      step.events.forEach(event => { add(event.action); add(event.detail); });
    }
    scenario.requiredCapabilities?.forEach(add);
  }
  return found;
};

describe("scenario content in Finnish and Swedish", () => {
  it("translates everything the shift scenarios put on screen, apart from names, addresses and numbers", () => {
    const missing = [...shownStrings()].filter(text => !neutral.has(text) && !Object.hasOwn(messages, text));
    expect(missing).toEqual([]);
  });

  it("gives each translation a text of its own, at least in Finnish", () => {
    const untranslated = [...shownStrings()]
      .filter(text => !neutral.has(text) && Object.hasOwn(messages, text))
      .filter(text => {
        const [finnish, swedish] = messages[text as keyof typeof messages];
        // Swedish shares some words with English (Patient); Finnish never does.
        return !finnish.trim() || !swedish.trim() || finnish === text;
      });
    expect(untranslated).toEqual([]);
  });
});

describe("scenario content in Polish", () => {
  /** Polish shares a few words with English (a status named "System", a town); anything else must differ. */
  const sameInPolish = new Set(["System", "Helsinki", "Turku", "Tampere", "Operator"]);

  it("names, in every language, a place that several towns share and each of those towns: the question that asks which one is built from the parts of the labels", () => {
    const names = new Set<string>();
    for (const scenario of scenarios.filter(item => shiftScenarios.includes(item.id))) {
      for (const step of scenario.steps) {
        const parts = (step.locations ?? []).map(location => location.label.split(",").map(part => part.trim()));
        if (parts.length > 1 && parts.every(part => part[0] === parts[0][0] && part.length > 1) && !/\d/.test(parts[0][0])) {
          names.add(parts[0][0]);
          for (const part of parts) names.add(part.slice(1).join(", "));
        }
      }
    }
    expect(names.size).toBeGreaterThan(3);
    const missing = [...names].filter(name => !Object.hasOwn(messages, name) || !Object.hasOwn(polishMessages, name));
    expect(missing).toEqual([]);
  });
  it("has a Polish text of its own for everything the shift scenarios put on screen", () => {
    const untranslated = [...shownStrings()]
      .filter(text => !neutral.has(text) && !sameInPolish.has(text))
      .filter(text => !Object.hasOwn(polishMessages, text) || polishMessages[text as keyof typeof polishMessages] === text);
    expect(untranslated).toEqual([]);
  });

  it("says in the catalogue exactly what the Polish callers and operators say, so a Polish call reads the same wherever its English reading is shown", () => {
    const lines = scenarios.filter(scenario => shiftScenarios.includes(scenario.id)).flatMap(scenario => scenario.steps.flatMap(step => step.transcript))
      .filter(line => line.language === "Polish");
    expect(lines.length).toBeGreaterThan(10);
    const different = lines.filter(line => polishMessages[line.translated as keyof typeof polishMessages] !== line.original)
      .map(line => `${line.id}: ${line.original} / ${polishMessages[line.translated as keyof typeof polishMessages]}`);
    expect(different).toEqual([]);
  });
});
