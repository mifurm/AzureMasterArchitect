// @vitest-environment node

import { describe, expect, it } from "vitest";
import { languages, requiresInterpreter } from "../core/languages.js";
import { firstRevealMs, lineEndMs, revealTimeline, scriptDurationMs, coreScripts, type CallScript } from "../core/scripts.js";
import { identifyLanguage } from "./lang-id.js";
import { routeForLanguage, type LanguageRoute } from "./routing.js";
import { allScripts, arabicScript, languageScripts, russianScript, samiScript, swedishScript } from "./scripts.js";
import { trainingText, type TrainedLanguage } from "./training-text.js";

const callerLines = (script: CallScript) => script.lines.filter((line) => line.speaker === "caller");

const expectedRoute: Record<string, LanguageRoute> = {
  ru: "ai-bridge-with-interpreter",
  ar: "ai-bridge-with-interpreter",
  uk: "ai-bridge-with-interpreter",
  sv: "native",
  fi: "native",
  sme: "human-interpreter-now"
};

describe("language call scripts", () => {
  for (const script of Object.values(languageScripts)) {
    it(`${script.id} is well formed`, () => {
      expect(script.lines.length).toBeGreaterThanOrEqual(7);
      expect(script.lines.length).toBeLessThanOrEqual(9);
      expect(new Set(script.lines.map((line) => line.id)).size).toBe(script.lines.length);
      let previousEnd = -1;
      for (const line of [...script.lines].sort((a, b) => a.startMs - b.startMs)) {
        expect(line.startMs, `${line.id} starts after the previous line ends`).toBeGreaterThanOrEqual(previousEnd);
        expect(line.durationMs).toBeGreaterThan(0);
        previousEnd = lineEndMs(line);
        for (const reveal of line.reveals ?? []) {
          expect(line.speaker, `${line.id} reveals come from the caller`).toBe("caller");
          expect(line.text, `${line.id} span`).toContain(reveal.span);
          expect(reveal.spanFi, `${line.id} has a Finnish span`).toBeTruthy();
          expect(line.translations.fi, `${line.id} spanFi`).toContain(reveal.spanFi);
        }
        expect(line.translations.en, `${line.id} English`).toBeTruthy();
        if (line.speaker === "caller") {
          expect(line.lang).toBe(script.callerLang);
          expect(line.translations.fi, `${line.id} Finnish`).toBeTruthy();
        } else {
          expect(line.lang).toBe("fi");
          if (script.callerLang !== "sme") expect(line.translations[script.callerLang], `${line.id} outbound`).toBeTruthy();
        }
      }
      const duration = scriptDurationMs(script);
      expect(duration).toBeGreaterThanOrEqual(35_000);
      expect(duration).toBeLessThanOrEqual(50_000);
      expect(firstRevealMs(script, "incident")).toBeDefined();
      expect(firstRevealMs(script, "location")).toBeDefined();
      expect(firstRevealMs(script, "patient-age")).toBeDefined();
      expect(firstRevealMs(script, "callback")).toBeDefined();
      expect(firstRevealMs(script, "breathing") ?? firstRevealMs(script, "consciousness")).toBeDefined();
      expect(script.amlAtMs).toBeGreaterThan(0);
      expect(script.amlAtMs).toBeLessThan(10_000);
      expect(script.aml.accuracyMeters).toBeGreaterThan(0);
      expect(script.aml.lat).toBeGreaterThan(59);
      expect(script.aml.lat).toBeLessThan(71);
      expect(script.aml.lon).toBeGreaterThan(19);
      expect(script.aml.lon).toBeLessThan(32);
      expect(script.aml.label).toContain(script.truth.location.split(",")[0]);
    });

    it(`${script.id} carries a truth record that matches its reveals`, () => {
      const timeline = revealTimeline(script);
      const valueOf = (kind: string) => timeline.find((entry) => entry.kind === kind)?.value;
      expect(valueOf("location")).toBe(script.truth.location);
      expect(valueOf("callback")).toBe(script.truth.callback);
      expect(Number(valueOf("patient-age"))).toBe(script.truth.patientAge);
      expect(script.truth.callback).toMatch(/^\+358 \d{2} 555 \d{4}$/);
      expect(script.needsInterpreter).toBe(requiresInterpreter(script.callerLang));
      expect(script.description).toMatch(/not validated by native speakers/i);
    });
  }

  it("is combined with the core scripts in allScripts", () => {
    expect(Object.keys(languageScripts)).toHaveLength(4);
    expect(Object.keys(allScripts).sort()).toEqual([...Object.keys(coreScripts), ...Object.keys(languageScripts)].sort());
    for (const id of Object.keys(languageScripts)) expect(allScripts[id].id).toBe(id);
  });

  it("writes the Arabic caller lines right to left in Arabic script", () => {
    expect(languages.ar.rtl).toBe(true);
    for (const line of callerLines(arabicScript)) expect(identifyLanguage(line.text).script).toBe("arabic");
    expect(arabicScript.needsInterpreter).toBe(true);
  });

  it("shows bilingual Swedish and Finnish address handling for the Swedish-speaking caller", () => {
    const location = swedishScript.lines.find((line) => line.reveals?.some((reveal) => reveal.kind === "location"));
    expect(location?.text).toContain("Auragatan 12 i Åbo");
    expect(location?.translations.fi).toContain("Aurakatu 12 Turussa");
    expect(swedishScript.truth.location).toBe("Aurakatu 12, Turku");
    const confirmation = swedishScript.lines.find((line) => line.speaker === "operator" && line.text.includes("Auragatan"));
    expect(confirmation?.text).toContain("Aurakatu 12");
    expect(swedishScript.needsInterpreter).toBe(false);
    expect(russianScript.truth.location).toContain("Turku");
  });

  it("keeps the Northern Sámi script honest: no machine translation, only what a human interpreter would supply", () => {
    expect(samiScript.needsInterpreter).toBe(true);
    expect(samiScript.description).toContain("do not offer Northern Sámi");
    expect(samiScript.description).toContain("HUMAN interpreter");
    expect(samiScript.description).toContain("not machine output");
    for (const line of samiScript.lines) {
      expect(line.translations.sme, `${line.id} has no Sámi rendering`).toBeUndefined();
      if (line.speaker === "caller") {
        expect(line.lang).toBe("sme");
        expect(line.reveals?.length ?? 0).toBeGreaterThan(0);
      }
    }
    expect(callerLines(samiScript).flatMap((line) => line.reveals ?? []).every((reveal) => reveal.spanFi && reveal.span)).toBe(true);
  });
});

describe("language scripts against the identifier and the router", () => {
  const scripts = Object.values(allScripts);

  it("identifies every caller line as the caller's language and every operator line as Finnish", () => {
    for (const script of scripts) {
      for (const line of script.lines) {
        const expected = line.speaker === "caller" ? script.callerLang : "fi";
        expect(identifyLanguage(line.text).top, `${line.id}: ${line.text}`).toBe(expected);
      }
    }
  });

  it("routes the call after the first caller line and after the whole caller side as the rules require", () => {
    for (const script of scripts) {
      const lines = callerLines(script);
      const first = routeForLanguage(identifyLanguage(lines[0].text)).route;
      const whole = routeForLanguage(identifyLanguage(lines.map((line) => line.text).join(" "))).route;
      expect(first, `${script.id} first caller line`).toBe(expectedRoute[script.callerLang]);
      expect(whole, `${script.id} whole caller side`).toBe(expectedRoute[script.callerLang]);
    }
  });

  it("has caller lines that are not copies of the identifier's training snippets", () => {
    for (const script of Object.values(languageScripts)) {
      const lang = script.callerLang as TrainedLanguage;
      if (!(lang in trainingText)) continue;
      const trained = new Set(trainingText[lang].map((sentence) => sentence.toLowerCase()));
      for (const line of callerLines(script)) expect(trained.has(line.text.toLowerCase()), line.id).toBe(false);
    }
  });
});
