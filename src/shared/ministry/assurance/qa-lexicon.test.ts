// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  alarmAnnouncements, bilingualAddresses, complaints, detectors, fill, incidentClassList, incidentClasses,
  instructions, qaLanguages, questions, script, spokenDigits, splitCompound, syntheticAddresses
} from "./qa-lexicon.js";

const sampleValues = { address: "Mannerheimintie 20, Helsinki", phone: "040 555 0112", age: 67, minutes: 15 };

describe("QA lexicon", () => {
  const detectorsByAct = [
    ...Object.entries(questions).map(([id, definition]) => ({ id: `question:${id}`, definition })),
    ...Object.entries(instructions).map(([id, definition]) => ({ id: `instruction:${id}`, definition }))
  ];

  it("recognises every covered wording and none of the gap wording", () => {
    for (const { id, definition } of detectorsByAct) {
      for (const language of qaLanguages) {
        for (const text of definition.covered[language]) {
          expect(definition.pattern[language].test(text), `${id} ${language} covered "${text}"`).toBe(true);
        }
        for (const text of definition.gaps[language]) {
          expect(definition.pattern[language].test(text), `${id} ${language} gap "${text}"`).toBe(false);
        }
      }
    }
  });

  it("keeps the detectors apart so one question cannot satisfy another", () => {
    for (const language of qaLanguages) {
      for (const asked of detectorsByAct) {
        for (const text of asked.definition.covered[language]) {
          const matches = detectorsByAct.filter((candidate) => candidate.definition.pattern[language].test(text)).map((candidate) => candidate.id);
          expect(matches, `${language} "${text}"`).toEqual([asked.id]);
        }
        for (const text of asked.definition.gaps[language]) {
          const matches = detectorsByAct.filter((candidate) => candidate.definition.pattern[language].test(text));
          expect(matches, `${language} gap "${text}"`).toEqual([]);
        }
      }
    }
  });

  it("does not let scripted acts trigger question detectors", () => {
    for (const language of qaLanguages) {
      const spoken = [
        ...script.open[language], ...script.askLocation[language], ...script.askCallback[language],
        ...script.advice[language], ...alarmAnnouncements.ems[language], ...alarmAnnouncements.rescue[language],
        ...alarmAnnouncements.police[language]
      ].map((text) => fill(text, sampleValues));
      for (const text of spoken) {
        for (const { id, definition } of detectorsByAct) {
          expect(definition.pattern[language].test(text), `${language} "${text}" must not match ${id}`).toBe(false);
        }
      }
    }
  });

  it("detects the address, the phone number, read-back cues, confirmations and alarm announcements", () => {
    for (const language of qaLanguages) {
      for (const text of script.readBack[language]) {
        const spoken = fill(text, sampleValues);
        expect(detectors.address.exec(spoken)?.[0]).toBe("Mannerheimintie 20");
        expect(detectors.readBackCue[language].test(spoken), spoken).toBe(true);
      }
      for (const text of script.callbackReadBack[language]) {
        expect(detectors.readBackCue[language].test(fill(text, sampleValues))).toBe(true);
        expect(detectors.phone.test(fill(text, sampleValues))).toBe(true);
      }
      for (const text of script.confirm[language]) expect(detectors.affirmative[language].test(text), text).toBe(true);
      for (const authority of ["ems", "rescue", "police"] as const) {
        for (const text of alarmAnnouncements[authority][language]) {
          expect(detectors.alarmAnnouncement[language].test(fill(text, sampleValues)), text).toBe(true);
        }
      }
    }
  });

  it("does not mistake complaints, answers or ages for addresses or phone numbers", () => {
    for (const language of qaLanguages) {
      for (const list of Object.values(complaints)) for (const text of list[language]) expect(detectors.address.test(text), text).toBe(false);
      for (const definition of Object.values(questions)) {
        for (const text of definition.answers[language]) {
          expect(detectors.address.test(fill(text, sampleValues)), text).toBe(false);
          expect(detectors.phone.test(fill(text, sampleValues)), text).toBe(false);
        }
      }
    }
  });

  it("does not treat a refusal as a confirmation", () => {
    for (const language of qaLanguages) {
      for (const text of script.confirm[language]) expect(detectors.negative[language].test(text), text).toBe(false);
    }
    expect(detectors.negative.fi.test("Ei, se ei ole oikein.")).toBe(true);
    expect(detectors.negative.sv.test("Nej, det stämmer inte.")).toBe(true);
    expect(detectors.negative.en.test("No, that is wrong.")).toBe(true);
    expect(detectors.negative.fi.test("Eilen oli hyvä")).toBe(false);
  });

  it("has a documented checklist for every incident class and weights that sum to one", () => {
    expect(incidentClassList.reduce((sum, info) => sum + info.weight, 0)).toBeCloseTo(1, 10);
    for (const info of incidentClassList) {
      expect(info.checklist.length).toBeGreaterThanOrEqual(2);
      for (const id of info.checklist) expect(questions[id]).toBeDefined();
      expect(Object.values(info.prior).reduce((sum, value) => sum + value, 0), info.id).toBeCloseTo(1, 10);
      expect(complaints[info.id].fi.length).toBeGreaterThan(0);
    }
    expect(incidentClasses.cardiac.authority).toBe("ems");
    expect(incidentClasses.fire.medical).toBe(false);
  });

  it("renders recogniser artefacts that the address and phone detectors cannot read", () => {
    expect(splitCompound("Mannerheimintie 20, Helsinki")).toBe("Mannerheimin tie 20, Helsinki");
    expect(splitCompound("Kauppakatu 24, Kuopio")).toBe("Kauppa katu 24, Kuopio");
    expect(splitCompound("Mannerheimvägen 20, Helsingfors")).toBe("Mannerheim vägen 20, Helsingfors");
    expect(splitCompound("Mannerheimintie 20")).not.toContain("Mannerheimintie");
    expect(spokenDigits("040 555 0112", "fi")).toBe("nolla neljä nolla, viisi viisi viisi, nolla yksi yksi kaksi");
    expect(spokenDigits("040 555 0112", "en")).toBe("zero four zero, five five five, zero one one two");
    expect(detectors.phone.test(spokenDigits("040 555 0112", "sv"))).toBe(false);
  });

  it("offers bilingual addresses for Swedish-language calls", () => {
    expect(bilingualAddresses.length).toBeGreaterThanOrEqual(3);
    expect(bilingualAddresses.every((address) => address.street.sv && address.city.sv)).toBe(true);
    expect(syntheticAddresses.length).toBeGreaterThan(bilingualAddresses.length);
  });
});
