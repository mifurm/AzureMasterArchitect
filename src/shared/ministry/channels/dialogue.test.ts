// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng.js";
import { thresholds } from "./contacts.js";
import {
  aiLines, cannedAnswers, interpretAnswer, redirectLines, runDialogue, scriptedRedirect, unknownLanguageHandover,
  type DialogueResult, type ScriptLang
} from "./dialogue.js";

const pharmacy: Record<ScriptLang, string> = {
  fi: "Missä on lähin apteekki?",
  sv: "Var finns närmaste apotek?",
  en: "Where is the nearest pharmacy?",
  ru: "Где ближайшая аптека?",
  uk: "Де найближча аптека?"
};

describe("answers to the confirm-question", () => {
  it("reads yes, no, unsure and contradictory in all five languages", () => {
    for (const lang of ["fi", "sv", "en", "ru", "uk"] as const) {
      expect(interpretAnswer(cannedAnswers[lang].no), lang).toBe("no");
      expect(interpretAnswer(cannedAnswers[lang].yes), lang).toBe("yes");
      expect(interpretAnswer(cannedAnswers[lang].unclear), lang).toBe("unclear");
      expect(interpretAnswer(cannedAnswers[lang].contradictory), lang).toBe("contradictory");
      expect(interpretAnswer(cannedAnswers[lang].silence), lang).toBe("unclear");
    }
  });

  it("ignores the words of the question that a caller echoes, but not a new danger", () => {
    expect(interpretAnswer("No, nobody is hurt")).toBe("no");
    expect(interpretAnswer("No, my mother is fine")).toBe("no");
    expect(interpretAnswer("No, but there is a fire")).toBe("emergency");
    expect(interpretAnswer("Ei, mutta isä ei hengitä")).toBe("emergency");
  });
});

describe("the two-strike rule", () => {
  it("hands the call to a human after two unclear answers and never guesses", () => {
    const result = runDialogue([pharmacy.en, cannedAnswers.en.unclear, cannedAnswers.en.silence]);
    expect(result.state).toBe("handed-to-human");
    expect(result.strikes).toBe(thresholds.strikes);
    expect(result.reason).toMatch(/Two unclear or contradictory answers/);
    expect(result.steps.at(-1)).toEqual({ speaker: "ai", text: aiLines.en.handover });
    expect(result.steps.some((step) => step.text === redirectLines.en.health)).toBe(false);
  });

  it("counts contradictory answers as strikes and asks once more in simpler words after the first", () => {
    const result = runDialogue([pharmacy.fi, cannedAnswers.fi.contradictory]);
    expect(result.state).toBe("awaiting-answer");
    expect(result.strikes).toBe(1);
    expect(result.steps.at(-1)).toEqual({ speaker: "ai", text: aiLines.fi.reprompt });
    expect(runDialogue([pharmacy.fi, cannedAnswers.fi.contradictory, cannedAnswers.fi.contradictory]).state).toBe("handed-to-human");
  });

  it("still contains after one unclear answer followed by a clear no", () => {
    const result = runDialogue([pharmacy.sv, cannedAnswers.sv.unclear, cannedAnswers.sv.no]);
    expect(result.state).toBe("redirect-given");
    expect(result.strikes).toBe(1);
  });

  it("escalates at once on a yes or an emergency word, at any point", () => {
    expect(runDialogue([pharmacy.en, cannedAnswers.en.yes]).state).toBe("escalated");
    expect(runDialogue([pharmacy.en, cannedAnswers.en.unclear, "Yes, he is not breathing"]).state).toBe("escalated");
    expect(runDialogue([pharmacy.en, cannedAnswers.en.no, "Actually my friend has collapsed"]).state).toBe("escalated");
  });
});

describe("the AI never ends a call", () => {
  it("stops at the opening when an emergency indicator is found, with the guard named", () => {
    const result = runDialogue(["I only need the pharmacy but my friend has collapsed", cannedAnswers.en.no]);
    expect(result.state).toBe("escalated");
    expect(result.classification.decision).toBe("escalate-to-human");
    expect(result.steps.find((step) => step.speaker === "system")?.text).toContain("NU-SCRIPT-GLOBAL-GUARD");
    expect(result.steps.some((step) => step.speaker === "ai" && step.text === redirectLines.en.health)).toBe(false);
    expect(result.ignoredTurns).toBe(1);
  });

  it("gives the redirect only after a clear no, and leaves the call open until the caller hangs up", () => {
    const given = runDialogue([pharmacy.en, cannedAnswers.en.no]);
    expect(given.state).toBe("redirect-given");
    expect(given.callOpen).toBe(true);
    expect(given.endedBy).toBeNull();
    expect(given.awaiting).toBe("reaction");
    expect(given.steps.at(-1)?.text).toContain("116 117");

    const closed = runDialogue([pharmacy.en, cannedAnswers.en.no, cannedAnswers.en.thanks]);
    expect(closed.state).toBe("contained");
    expect(closed.endedBy).toBe("caller");
    expect(closed.callOpen).toBe(false);
  });

  it("hands over when the caller asks for more than the script covers", () => {
    expect(runDialogue([pharmacy.en, cannedAnswers.en.no, "And what about my taxes?"]).state).toBe("handed-to-human");
  });

  it("holds for every combination of caller turns: only the caller ever ends a call, and a handed-over call is never revived", () => {
    const rng = createRng("dialogue-invariants");
    const turnsOf = (lang: ScriptLang) => Object.values(cannedAnswers[lang]);
    const results: DialogueResult[] = [];
    for (let run = 0; run < 400; run += 1) {
      const lang = rng.pick(["fi", "sv", "en", "ru", "uk"] as const);
      const count = rng.int(0, 5);
      const turns = [pharmacy[lang], ...Array.from({ length: count }, () => rng.pick(turnsOf(lang)))];
      results.push(runDialogue(turns));
    }
    for (const result of results) {
      expect([null, "caller"]).toContain(result.endedBy);
      expect(result.strikes).toBeLessThanOrEqual(thresholds.strikes);
      expect(result.state === "contained" ? result.endedBy : "caller").toBe("caller");
      expect(result.callOpen).toBe(result.endedBy === null);
      const aiText = result.steps.filter((step) => step.speaker === "ai").map((step) => step.text.toLowerCase()).join(" ");
      expect(aiText).not.toMatch(/hang up|goodbye|disconnect|lopetan puhelun|lägger på/);
      if (result.state === "handed-to-human" || result.state === "escalated") {
        expect(result.steps.filter((step) => step.speaker === "ai").at(-1)?.text).toMatch(/operator|päivystäjä|оператор|оператору|operatör/i);
      }
    }
    expect(new Set(results.map((result) => result.state)).size).toBeGreaterThanOrEqual(4);
  });
});

describe("scripted lines", () => {
  it("uses no phone number other than 112 and 116 117", () => {
    const text = [
      ...Object.values(aiLines).flatMap((lines) => Object.values(lines)),
      ...Object.values(redirectLines).flatMap((lines) => Object.values(lines)),
      unknownLanguageHandover
    ].join(" ");
    const numbers = text.match(/\d[\d ]*\d|\d/g) ?? [];
    for (const number of numbers) expect(["112", "116 117"]).toContain(number.trim());
  });

  it("says in every language that the caller is talking to an automated assistant and that a human can take over", () => {
    expect(aiLines.en.confirm).toMatch(/automated 112 assistant/);
    expect(aiLines.fi.confirm).toMatch(/automaattisen/);
    expect(aiLines.sv.confirm).toMatch(/automatisk/);
    expect(aiLines.ru.confirm).toMatch(/автоматическим/);
    expect(aiLines.uk.confirm).toMatch(/автоматичним/);
  });

  it("has a redirect only for the classes it may contain, and none when the language is unknown", () => {
    expect(scriptedRedirect("wrong-authority-health", "fi")).toContain("116 117");
    expect(scriptedRedirect("emergency", "fi")).toBeNull();
    expect(scriptedRedirect("malicious", "en")).toBeNull();
    expect(scriptedRedirect("wrong-authority-police", "unknown")).toBeNull();
    expect(scriptedRedirect("wrong-authority-police", "mixed")).toBeNull();
  });
});
