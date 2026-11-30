// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scenarios } from "../server/data/scenarios";
import { messages } from "./messages";

/** The six scenarios the shift plays; the eCall contact reuses one of them. */
const shiftScenarios = ["fi-chest-pain", "sv-fall", "en-non-urgent", "ru-ambiguous-location", "en-hidden-emergency", "fi-correction"];

/** Names, addresses, numbers, identifiers and international abbreviations read the same in every language. */
const neutral = new Set([
  "Mannerheimintie 20, Helsinki", "Mannerheimintie 20, 00100 Helsinki", "Mannerheimintie 20, 00100 Helsinki, apartment 8",
  "Mannerheimintie 20, 00100 Helsinki, apartment 18", "Aurakatu 12, Turku", "Aurakatu 12, 20100 Turku",
  "Elina Korhonen", "+358 40 555 0112", "18",
  "INC-DRAFT-2401", "INC-DRAFT-2402", "CONTACT-2403", "ALS", "BLS"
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
