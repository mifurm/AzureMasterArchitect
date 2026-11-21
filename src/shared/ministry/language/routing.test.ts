// @vitest-environment node

import { describe, expect, it } from "vitest";
import { languageList, requiresInterpreter, type LangCode } from "../core/languages.js";
import { createRng } from "../core/rng.js";
import { heldOutSentences } from "./heldout-sentences.js";
import { identifyLanguage } from "./lang-id.js";
import { CONFIRM_BELOW_CONFIDENCE, routeForLanguage, type LanguageRoute, type RoutingInput } from "./routing.js";

const expectedRoute: Record<LangCode, LanguageRoute> = {
  fi: "native",
  sv: "native",
  en: "native",
  ru: "ai-bridge-with-interpreter",
  uk: "ai-bridge-with-interpreter",
  ar: "ai-bridge-with-interpreter",
  sme: "human-interpreter-now"
};

const decided = (top: RoutingInput["top"], confidence = 0.95, overrides: Partial<RoutingInput> = {}): RoutingInput => ({
  top,
  confidence,
  needsMoreSpeech: false,
  probabilities: { fi: 0, sv: 0, en: 0, ru: 0, uk: 0, ar: 0, sme: 0, ...(top === "unknown" ? {} : { [top]: 1 }) },
  ...overrides
});

describe("routing by identified language", () => {
  it("handles Finnish, Swedish and English natively without requesting an interpreter", () => {
    for (const lang of ["fi", "sv", "en"] as const) {
      const routing = routeForLanguage(decided(lang));
      expect(routing.route).toBe("native");
      expect(routing.interpreterShouldBeRequestedImmediately).toBe(false);
      expect(routing.machineTranscriptAllowed).toBe(true);
    }
    expect(routeForLanguage(decided("en")).reason).toContain("without interpretation");
  });

  it("runs the AI bridge for Russian, Ukrainian and Arabic while the interpreter is requested in parallel", () => {
    for (const lang of ["ru", "uk", "ar"] as const) {
      const routing = routeForLanguage(decided(lang));
      expect(routing.route).toBe("ai-bridge-with-interpreter");
      expect(routing.interpreterShouldBeRequestedImmediately).toBe(true);
      expect(routing.machineTranscriptAllowed).toBe(true);
      expect(routing.caveats.join(" ")).toContain("never replaces the interpreter");
      expect(routing.caveats.join(" ")).toContain("not been validated");
    }
    expect(routeForLanguage(decided("ar")).caveats.join(" ")).toContain("dialect");
  });

  it("mentions a close runner-up so the operator can doubt the identification", () => {
    const routing = routeForLanguage(decided("uk", 0.9, { probabilities: { fi: 0, sv: 0, en: 0, ru: 0.15, uk: 0.85, ar: 0, sme: 0 } }));
    expect(routing.route).toBe("ai-bridge-with-interpreter");
    expect(routing.caveats.join(" ")).toContain("Russian second (15%)");
  });

  it("sends Northern Sámi straight to a human interpreter and never allows a machine transcript", () => {
    const routing = routeForLanguage(decided("sme"));
    expect(routing).toMatchObject({
      route: "human-interpreter-now",
      interpreterShouldBeRequestedImmediately: true,
      machineTranscriptAllowed: false
    });
    expect(routing.reason).toContain("not offered by Azure");
    expect(routing.caveats.join(" ")).toContain("fabricated");
    expect(routing.caveats.join(" ")).toContain("Sámi-aware component");
  });

  it("sends an unknown language to a human interpreter without a machine transcript", () => {
    const routing = routeForLanguage(decided("unknown", 0.9));
    expect(routing).toMatchObject({
      route: "human-interpreter-now",
      interpreterShouldBeRequestedImmediately: true,
      machineTranscriptAllowed: false
    });
  });

  it("asks the caller instead of routing when confidence is low or speech is short", () => {
    expect(routeForLanguage(decided("ru", CONFIRM_BELOW_CONFIDENCE - 0.01)).route).toBe("confirm-language");
    expect(routeForLanguage(decided("ru", CONFIRM_BELOW_CONFIDENCE)).route).toBe("ai-bridge-with-interpreter");
    expect(routeForLanguage(decided("fi", 0.99, { needsMoreSpeech: true })).route).toBe("confirm-language");
    expect(routeForLanguage(decided("sme", 0.5)).route).toBe("confirm-language");
    expect(routeForLanguage(decided("unknown", 0.2, { needsMoreSpeech: true })).route).toBe("confirm-language");
  });

  it("offers the likely languages in the confirmation question and requests an interpreter only when one is likely", () => {
    const cyrillic = routeForLanguage(decided("ru", 0.5, {
      needsMoreSpeech: true, probabilities: { fi: 0, sv: 0, en: 0, ru: 0.6, uk: 0.4, ar: 0, sme: 0 }
    }));
    expect(cyrillic.confirmLanguages).toEqual(["ru", "uk"]);
    expect(cyrillic.interpreterShouldBeRequestedImmediately).toBe(true);
    expect(cyrillic.machineTranscriptAllowed).toBe(false);
    expect(cyrillic.caveats.join(" ")).toContain("Ask one short question in: Russian, Ukrainian.");

    const latin = routeForLanguage(decided("fi", 0.4, {
      needsMoreSpeech: true, probabilities: { fi: 0.6, sv: 0.25, en: 0.1, ru: 0, uk: 0, ar: 0, sme: 0.05 }
    }));
    expect(latin.confirmLanguages).toEqual(["fi", "sv", "en"]);
    expect(latin.interpreterShouldBeRequestedImmediately).toBe(false);

    const nothing = routeForLanguage(decided("unknown", 0, { needsMoreSpeech: true }));
    expect(nothing.confirmLanguages).toEqual(["fi", "sv", "en"]);
    expect(nothing.interpreterShouldBeRequestedImmediately).toBe(false);
    expect(nothing.reason).toContain("Too little speech");
  });

  it("requests an interpreter exactly for the languages the Agency does not serve natively", () => {
    for (const { code } of languageList) {
      const routing = routeForLanguage(decided(code));
      expect(routing.route, code).toBe(expectedRoute[code]);
      expect(routing.interpreterShouldBeRequestedImmediately, code).toBe(requiresInterpreter(code));
    }
  });

  it("works with only the verdict when the probability table is not available", () => {
    expect(routeForLanguage({ top: "ru", confidence: 0.9, needsMoreSpeech: false }).route).toBe("ai-bridge-with-interpreter");
    const asking = routeForLanguage({ top: "uk", confidence: 0.4, needsMoreSpeech: true });
    expect(asking.route).toBe("confirm-language");
    expect(asking.confirmLanguages).toEqual(["uk"]);
    expect(asking.interpreterShouldBeRequestedImmediately).toBe(true);
  });
});

describe("routing of identified held-out sentences", () => {
  const route = (text: string): LanguageRoute => routeForLanguage(identifyLanguage(text)).route;

  const outcome = (transform: (sentence: string, lang: LangCode) => string): { direct: number; confirm: number; wrong: string[]; total: number } => {
    const result = { direct: 0, confirm: 0, wrong: [] as string[], total: 0 };
    for (const lang of Object.keys(heldOutSentences) as LangCode[]) {
      for (const sentence of heldOutSentences[lang]) {
        const actual = route(transform(sentence, lang));
        result.total += 1;
        if (actual === expectedRoute[lang]) result.direct += 1;
        else if (actual === "confirm-language") result.confirm += 1;
        else result.wrong.push(`${lang} -> ${actual}: ${sentence}`);
      }
    }
    return result;
  };

  const clean = outcome((sentence) => sentence);
  it(`routes ${clean.direct} of ${clean.total} held-out sentences to the expected route, asks for confirmation on ${clean.confirm} and misroutes ${clean.wrong.length}`, () => {
    expect(clean.wrong).toEqual([]);
    expect(clean.direct / clean.total).toBeGreaterThanOrEqual(0.9);
  });

  const rng = createRng("routing-noise");
  const alphabets = Object.fromEntries((Object.keys(heldOutSentences) as LangCode[]).map((lang) => [
    lang, [...heldOutSentences[lang].join(" ").toLowerCase()].filter((character) => /\p{L}/u.test(character))
  ])) as Record<LangCode, string[]>;
  const noisy = outcome((sentence, lang) =>
    [...sentence].map((character) => (/\p{L}/u.test(character) && rng.chance(0.1) ? (rng.chance(0.5) ? "" : rng.pick(alphabets[lang])) : character)).join(""));
  it(`with 10% character corruption it still never misroutes: ${noisy.direct} direct, ${noisy.confirm} asked to confirm, ${noisy.wrong.length} misrouted of ${noisy.total}`, () => {
    expect(noisy.wrong).toEqual([]);
  });

  it("sends Northern Sámi to a human interpreter now, or at worst asks the caller, and never to a machine route", () => {
    const sami = heldOutSentences.sme.map((sentence) => ({ sentence, result: identifyLanguage(sentence) }));
    for (const { sentence, result } of sami) {
      const routing = routeForLanguage(result);
      expect(["human-interpreter-now", "confirm-language"], sentence).toContain(routing.route);
      if (routing.route === "human-interpreter-now") {
        expect(routing.machineTranscriptAllowed, sentence).toBe(false);
        expect(routing.interpreterShouldBeRequestedImmediately, sentence).toBe(true);
      }
      if (result.wordCount >= 5) expect(routing.route, sentence).toBe("human-interpreter-now");
    }
    const direct = sami.filter(({ result }) => routeForLanguage(result).route === "human-interpreter-now").length;
    expect(direct / sami.length).toBeGreaterThanOrEqual(0.85);
  });
});
