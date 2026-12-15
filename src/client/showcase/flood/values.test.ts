import { describe, expect, it } from "vitest";
import { messages } from "../../messages";
import { localise, type UiLanguage } from "../../i18n";
import { archetypeProfiles, defaultGenuine, defaultOperations, describeAssumptions } from "../../../shared/ministry/flood/profiles";
import { assumptionLabel, translateAssumptionValue } from "./values";

const rows = describeAssumptions(defaultGenuine, archetypeProfiles, defaultOperations);
const languages = ["fi", "sv", "pl"] as const;

// Words of the English text of the table that no Finnish, Swedish or Polish text of it contains.
const english = /\b(?:the|of|and|with|without|after|once|when|needed|otherwise|times|calls|hangs|tries|again|within|buckets|removed|lifted|stop|seats|late|lost|over|usual|volume|level|service|campaign|signature|flagged|never|about|taking|carry|seconds|patience)\b/i;

describe("the table of assumptions in Finnish, Swedish and Polish (RF-54)", () => {
  it("has a reason, in the catalogue, for every row, and a name for every row and every aspect of a name", () => {
    expect(rows.length).toBeGreaterThanOrEqual(40);
    for (const row of rows) {
      expect(Object.hasOwn(messages, row.note.why), `reason of "${row.label}"`).toBe(true);
      const aspect = /^(.+): (.+)$/.exec(row.label);
      const names = aspect && !Object.hasOwn(messages, row.label) ? [aspect[1], aspect[2]] : [row.label];
      for (const name of names) expect(Object.hasOwn(messages, name), `name "${name}"`).toBe(true);
    }
  });

  for (const language of languages) {
    it(`${language}: says every name and every value without a word of English, and with a decimal comma`, () => {
      const tr = (text: string): string => localise(language as UiLanguage, text);
      for (const row of rows) {
        const label = assumptionLabel(row.label, tr);
        const value = translateAssumptionValue(row.value, language);
        expect(label, row.label).not.toMatch(english);
        expect(value, `${row.label}: ${row.value}`).not.toMatch(english);
        expect(tr(row.note.why), row.label).not.toBe(row.note.why);
        expect(value, row.value).not.toMatch(/\d\.\d/);
      }
    });
  }

  it("leaves English as it is, and a value that is only a figure and a unit as it is", () => {
    for (const row of rows) expect(translateAssumptionValue(row.value, "en")).toBe(row.value);
    expect(translateAssumptionValue("10 min", "fi")).toBe("10 min");
    expect(translateAssumptionValue("0.5 %", "fi")).toBe("0,5 %");
    expect(translateAssumptionValue("0.5 %", "pl")).toBe("0,5 %");
  });

  it("puts the figures of a value into the words of the language in their place", () => {
    const patience = "hangs up after 60 s, tries again 80 % of the time after 5 s, up to 4 times";
    expect(translateAssumptionValue(patience, "fi")).toBe("katkaisee 60 s kuluttua, soittaa uudelleen 80 % kerroista 5 s kuluttua, enintään 4 kertaa");
    expect(translateAssumptionValue(patience, "sv")).toBe("lägger på efter 60 s, ringer igen i 80 % av fallen efter 5 s, högst 4 gånger");
    expect(translateAssumptionValue(patience, "pl")).toBe("rozłącza się po 60 s, dzwoni ponownie w 80 % przypadków po 5 s, najwyżej 4 razy");
    expect(translateAssumptionValue("never hangs up, tries again 0 % of the time after 0 s, up to 0 times", "sv")).toBe("lägger aldrig på, ringer igen i 0 % av fallen efter 0 s, högst 0 gånger");
    expect(translateAssumptionValue("75 s (cv 0.8)", "fi")).toBe("75 s (vaihtelukerroin 0,8)");
  });

  it("puts an attack and an aspect of it together in the language of the screen", () => {
    const tr = (text: string): string => localise("fi", text);
    expect(assumptionLabel("Silent-call bots: operator seconds per call", tr)).toBe("Hiljaisia puheluita soittavat robotit: päivystäjän sekunnit puhelua kohti");
    expect(assumptionLabel("Overload noticed", tr)).toBe("Ylikuormitus huomataan");
  });
});
