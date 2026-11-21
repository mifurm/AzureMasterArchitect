// @vitest-environment node

import { describe, expect, it } from "vitest";
import type { LangCode } from "../core/languages.js";
import { createRng, type Rng } from "../core/rng.js";
import { heldOutSentences, unsupportedLanguageSentences } from "./heldout-sentences.js";
import { createLanguageIdentifier, identifyLanguage, MIN_LETTERS, MIN_WORDS } from "./lang-id.js";
import { routeForLanguage } from "./routing.js";
import { trainingText, type TrainedLanguage } from "./training-text.js";

const codes = Object.keys(heldOutSentences) as LangCode[];

interface Accuracy {
  overall: number;
  correct: number;
  total: number;
  byLanguage: Record<LangCode, number>;
}

const measure = (identify: (text: string) => { top: string }, transform: (sentence: string, lang: LangCode) => string = (sentence) => sentence): Accuracy => {
  const byLanguage = {} as Record<LangCode, number>;
  let correct = 0;
  let total = 0;
  for (const lang of codes) {
    const hits = heldOutSentences[lang].filter((sentence) => identify(transform(sentence, lang)).top === lang).length;
    byLanguage[lang] = hits / heldOutSentences[lang].length;
    correct += hits;
    total += heldOutSentences[lang].length;
  }
  return { overall: correct / total, correct, total, byLanguage };
};

const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;
const perLanguage = (accuracy: Accuracy): string => codes.map((lang) => `${lang} ${pct(accuracy.byLanguage[lang])}`).join(", ");

/** ASR-style noise: each letter is dropped or replaced by another letter of the language with the given probability. */
const corrupt = (text: string, rate: number, rng: Rng, alphabet: readonly string[]): string => {
  let corrupted = "";
  for (const character of text) {
    if (!/\p{L}/u.test(character) || !rng.chance(rate)) corrupted += character;
    else if (rng.chance(0.5)) corrupted += rng.pick(alphabet);
  }
  return corrupted;
};

const alphabets = Object.fromEntries(codes.map((lang) => [
  lang, [...heldOutSentences[lang].join(" ").toLowerCase()].filter((character) => /\p{L}/u.test(character))
])) as Record<LangCode, string[]>;

const noisy = (rate: number, seed: string): Accuracy => {
  const rng = createRng(seed);
  return measure(identifyLanguage, (sentence, lang) => corrupt(sentence, rate, rng, alphabets[lang]));
};

const clean = measure(identifyLanguage);
const noise10 = ["noise-a", "noise-b", "noise-c"].map((seed) => noisy(0.1, seed));
const noise20 = ["noise-d", "noise-e", "noise-f"].map((seed) => noisy(0.2, seed));
const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
const shingles = (text: string, size: number): string[] =>
  Array.from({ length: Math.max(0, words(text).length - size + 1) }, (_, index) => words(text).slice(index, index + size).join(" "));

describe("held-out accuracy (synthetic sentences, not real 112 audio)", () => {
  it("has at least 30 held-out sentences per language and 20 each for the Russian/Ukrainian pair", () => {
    for (const lang of codes) expect(heldOutSentences[lang].length, lang).toBeGreaterThanOrEqual(30);
    expect(heldOutSentences.ru.length).toBeGreaterThanOrEqual(20);
    expect(heldOutSentences.uk.length).toBeGreaterThanOrEqual(20);
  });

  it(`identifies the held-out sentences: ${pct(clean.overall)} overall (${clean.correct}/${clean.total}); ${perLanguage(clean)}`, () => {
    expect(clean.overall).toBeGreaterThanOrEqual(0.93);
    for (const lang of codes) expect(clean.byLanguage[lang], lang).toBeGreaterThanOrEqual(0.85);
  });

  it(`stays accurate under 10% character corruption: ${noise10.map((run) => pct(run.overall)).join(", ")} over three seeds (mean ${pct(mean(noise10.map((run) => run.overall)))})`, () => {
    for (const run of noise10) expect(run.overall).toBeGreaterThanOrEqual(0.8);
  });

  it(`and under 20% corruption: ${noise20.map((run) => pct(run.overall)).join(", ")} (mean ${pct(mean(noise20.map((run) => run.overall)))})`, () => {
    for (const run of noise20) expect(run.overall).toBeGreaterThanOrEqual(0.8);
  });

  const separation = (lang: "ru" | "uk", accuracy: Accuracy): number => accuracy.byLanguage[lang];
  it(`separates Ukrainian from Russian: Russian ${pct(separation("ru", clean))} and Ukrainian ${pct(separation("uk", clean))} clean, ${pct(mean(noise10.map((run) => separation("ru", run))))} and ${pct(mean(noise10.map((run) => separation("uk", run))))} with 10% noise`, () => {
    expect(heldOutSentences.ru.length).toBeGreaterThanOrEqual(20);
    expect(heldOutSentences.uk.length).toBeGreaterThanOrEqual(20);
    expect(separation("ru", clean)).toBeGreaterThanOrEqual(0.9);
    expect(separation("uk", clean)).toBeGreaterThanOrEqual(0.9);
    expect(mean(noise10.map((run) => separation("ru", run)))).toBeGreaterThanOrEqual(0.9);
    expect(mean(noise10.map((run) => separation("uk", run)))).toBeGreaterThanOrEqual(0.9);
  });

  it("is accurate on 5-word fragments and never confident about a wrong language on them", () => {
    let correct = 0;
    let total = 0;
    for (const lang of codes) {
      for (const sentence of heldOutSentences[lang]) {
        const result = identifyLanguage(sentence.split(/\s+/).slice(0, 5).join(" "));
        total += 1;
        if (result.top === lang) correct += 1;
        else expect(routeForLanguage(result).route, `${lang}: ${sentence}`).toBe("confirm-language");
      }
    }
    expect(correct / total).toBeGreaterThanOrEqual(0.93);
  });

  it("takes its verdicts from the training snippets, not from a lookup or fixed rules", () => {
    const swapped = createLanguageIdentifier({ ...trainingText, ru: trainingText.uk, uk: trainingText.ru });
    for (const [lang, other] of [["ru", "uk"], ["uk", "ru"]] as const) {
      const flipped = heldOutSentences[lang].filter((sentence) => swapped(sentence).top === other).length;
      expect(flipped / heldOutSentences[lang].length, lang).toBeGreaterThanOrEqual(0.9);
    }
  });

  it("keeps the training snippets disjoint from the held-out sentences", () => {
    for (const lang of Object.keys(trainingText) as TrainedLanguage[]) {
      const trainedSentences = new Set(trainingText[lang].map((sentence) => words(sentence).join(" ")));
      const trainedShingles = new Set(trainingText[lang].flatMap((sentence) => shingles(sentence, 4)));
      for (const sentence of heldOutSentences[lang]) {
        expect(trainedSentences.has(words(sentence).join(" ")), sentence).toBe(false);
        expect(shingles(sentence, 4).filter((shingle) => trainedShingles.has(shingle)), sentence).toEqual([]);
      }
    }
  });
});

describe("language identification result", () => {
  it("returns normalised probabilities, ranked alternatives and a consistent margin", () => {
    for (const lang of codes) {
      const result = identifyLanguage(heldOutSentences[lang][0]);
      expect(Object.values(result.probabilities).reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 9);
      expect(result.alternatives.length).toBeGreaterThanOrEqual(1);
      expect(result.alternatives.length).toBeLessThanOrEqual(3);
      expect(result.alternatives[0].lang).toBe(result.top);
      const probabilities = result.alternatives.map((alternative) => alternative.probability);
      expect([...probabilities].sort((a, b) => b - a)).toEqual(probabilities);
      expect(result.margin).toBeCloseTo(probabilities[0] - (probabilities[1] ?? 0), 9);
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.confidence).toBeLessThanOrEqual(probabilities[0]);
    }
  });

  it("uses the script as a hard pre-filter", () => {
    const cyrillic = identifyLanguage("Мой отец упал и не отвечает.");
    expect(cyrillic.script).toBe("cyrillic");
    expect(cyrillic.probabilities.fi + cyrillic.probabilities.sv + cyrillic.probabilities.en + cyrillic.probabilities.ar + cyrillic.probabilities.sme).toBe(0);
    const arabic = identifyLanguage("والدي سقط ولا يرد علي.");
    expect(arabic).toMatchObject({ top: "ar", script: "arabic", supportedByAzure: true, margin: 1 });
    const sami = identifyLanguage("Mu áhčči gahčai ja ii vástit.");
    expect(sami).toMatchObject({ top: "sme", script: "latin", supportedByAzure: false });
    expect(sami.probabilities.ru + sami.probabilities.uk + sami.probabilities.ar).toBe(0);
  });

  it("explains the verdict with distinctive letters, function words and trigrams", () => {
    const ukrainian = identifyLanguage("Моєму батькові погано, він упав і не відповідає.");
    expect(ukrainian.evidence[0]).toMatchObject({ kind: "script", feature: "Cyrillic" });
    expect(ukrainian.evidence.filter((feature) => feature.kind === "letter").map((feature) => feature.feature)).toContain("і");
    const russian = identifyLanguage("Мы не знаем, что это было, и очень боимся.");
    expect(russian.evidence.filter((feature) => feature.kind === "letter").map((feature) => feature.feature).some((letter) => "ыэ".includes(letter))).toBe(true);
    const sami = identifyLanguage("Mu áhčči gahčai ja ii vástit, mun dárbbašan ambulánssa.");
    expect(sami.evidence.filter((feature) => feature.kind === "letter").map((feature) => feature.feature)).toContain("á");
    expect(sami.evidence.map((feature) => feature.kind)).toEqual(expect.arrayContaining(["script", "letter", "word", "ngram"]));
    for (const result of [ukrainian, russian, sami]) {
      const weights = result.evidence.slice(1).map((feature) => feature.weight);
      expect(weights.every((weight) => weight > 0)).toBe(true);
      expect(result.evidence.slice(1).length).toBeLessThanOrEqual(9);
    }
  });

  it("reports unknown for scripts and alphabets that no supported language uses", () => {
    const cases: [string, string][] = [
      ["我父亲摔倒了，他没有反应，请马上派救护车到这里来", "other"],
      ["Ο πατέρας μου έπεσε και δεν απαντά, παρακαλώ στείλτε βοήθεια", "other"],
      ["אבא שלי נפל והוא לא עונה, בבקשה תשלחו עזרה", "other"],
      ["پدرم افتاده و جواب نمی‌دهد، لطفاً کمک کنید", "arabic"],
      ["Мој отац је пао и не одговара, молим пошаљите хитну помоћ.", "cyrillic"],
      ["Çocuğum merdivenlerden düştü, şu an uyanmıyor ve çok soluk görünüyor, hemen yardım gönderin.", "latin"],
      ["Mój ojciec upadł i nie odpowiada, proszę natychmiast wysłać karetkę, żona płacze.", "latin"]
    ];
    for (const [text, script] of cases) {
      const result = identifyLanguage(text);
      expect(result.top, text).toBe("unknown");
      expect(result.script, text).toBe(script);
      expect(result.alternatives, text).toEqual([]);
      expect(result.supportedByAzure, text).toBe(false);
      expect(result.warnings.length, text).toBeGreaterThan(0);
      expect(routeForLanguage(result).route, text).toBe("human-interpreter-now");
    }
  });

  it("does not mistake Arabic dialect spelling or mixed-script addresses for another language", () => {
    expect(identifyLanguage("أبوي وگع من الدرج وما يگدر يقوم، تعالوا بسرعة.").top).toBe("ar");
    expect(identifyLanguage("چان عندنا ضيف وفجأة طاح على الأرض.").top).toBe("ar");
    expect(identifyLanguage("رقمي ٠٤٠ ٥٥٥ ٠١١٢ مع التشكيل: أَنَا هُنَا").script).toBe("arabic");
    const mixed = identifyLanguage("العنوان Mannerheimintie 20 في هلسنكي، والمريض رجل مسن.");
    expect(mixed.top).toBe("ar");
    expect(mixed.warnings.join(" ")).toContain("Mixed scripts");
  });

  it("is never confident about languages the identifier does not know", () => {
    const sentences = Object.values(unsupportedLanguageSentences).flat();
    const guarded = sentences.filter((sentence) => ["confirm-language", "human-interpreter-now"].includes(routeForLanguage(identifyLanguage(sentence)).route));
    expect(sentences.length).toBeGreaterThanOrEqual(20);
    expect(guarded.length / sentences.length, `${guarded.length}/${sentences.length} not routed as a supported language`).toBeGreaterThanOrEqual(0.9);
  });
});

describe("short input", () => {
  it("flags a single word or three characters as needing more speech, with low confidence", () => {
    for (const text of ["Hei", "Apua", "Help", "Hätäkeskus", "Помогите", "Допоможіть", "النجدة", "Veahkki", "abc", "112"]) {
      const result = identifyLanguage(text);
      expect(result.needsMoreSpeech, text).toBe(true);
      expect(result.confidence, text).toBeLessThan(0.5);
      const routing = routeForLanguage(result);
      expect(routing.route, text).toBe("confirm-language");
      expect(routing.machineTranscriptAllowed, text).toBe(false);
    }
  });

  it("returns no language at all when nothing was heard", () => {
    for (const text of ["", "   ", "112", "040 555 0112", "?!"]) {
      const result = identifyLanguage(text);
      expect(result).toMatchObject({ top: "unknown", script: "none", confidence: 0, needsMoreSpeech: true, letterCount: 0 });
      expect(routeForLanguage(result).interpreterShouldBeRequestedImmediately).toBe(false);
    }
  });

  it("needs at least the documented amount of speech and gains confidence as speech grows", () => {
    expect(identifyLanguage("Mu isä kaatui").needsMoreSpeech).toBe(true);
    const enough = identifyLanguage("Mu isä kaatui kotona");
    expect(enough.wordCount).toBeGreaterThanOrEqual(MIN_WORDS);
    expect(enough.letterCount).toBeGreaterThanOrEqual(MIN_LETTERS);
    expect(enough.needsMoreSpeech).toBe(false);
    const sentence = "Isäni on kaatunut kotona eikä hän vastaa, tarvitsen ambulanssin heti.";
    const confidences = [1, 2, 4, 7, 10].map((count) => identifyLanguage(sentence.split(" ").slice(0, count).join(" ")).confidence);
    expect([...confidences].sort((a, b) => a - b)).toEqual(confidences);
    expect(confidences[0]).toBeLessThan(0.3);
    expect(confidences[confidences.length - 1]).toBeGreaterThan(0.9);
  });

  it("lowers the confidence for text that is mostly names, numbers and addresses", () => {
    const named = identifyLanguage("Aleksis Kiven katu neljätoista, Helsinki, Mannerheimintie kaksikymmentä");
    const sentence = identifyLanguage("Olen Aleksis Kiven kadulla numero neljätoista Helsingissä ja tarvitsen apua.");
    expect(named.confidence).toBeLessThan(sentence.confidence);
    expect(named.warnings.join(" ")).toContain("function words");
  });
});
