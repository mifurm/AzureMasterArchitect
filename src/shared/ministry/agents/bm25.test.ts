// @vitest-environment node

import { describe, expect, it } from "vitest";
import { bm25Params, descriptorWeight, foldWords, lexiconSize, passageCount, retrieve, retrieveDetailed, stemEnglish } from "./bm25.js";
import { heldOutQueries, retrievalEvalSet, tunedQueries } from "./bm25-eval-set.js";
import { guidelineDisclaimer, guidelinePassages, passageByTopic } from "./guidelines.js";
import { evaluateRetrieval } from "./retrieval-eval.js";

describe("synthetic guideline corpus", () => {
  it("holds at least 24 short English passages with SYNTHETIC-DEMO-0.1 ids and the topics the demo needs", () => {
    expect(guidelinePassages.length).toBeGreaterThanOrEqual(24);
    expect(guidelinePassages.every((passage, index) => passage.id === `SYNTHETIC-DEMO-0.1 §${index + 1}`)).toBe(true);
    expect(new Set(guidelinePassages.map((passage) => passage.topic)).size).toBe(guidelinePassages.length);
    for (const topic of ["chest-pain", "stroke", "fall", "unconscious", "fire", "road-accident", "drowning", "choking", "bleeding",
      "poisoning", "cardiac-arrest", "domestic-violence", "missing-child"]) {
      expect(() => passageByTopic(topic)).not.toThrow();
    }
    expect(guidelinePassages.every((passage) => passage.synthetic === true && passage.text.length < 520)).toBe(true);
    expect(guidelineDisclaimer).toMatch(/not an operational guideline/i);
  });
});

describe("BM25 retrieval", () => {
  it("scores passages with Okapi BM25 and returns them best first, with the matched terms", () => {
    const hits = retrieve("chest pain and sweating", 3);
    expect(hits).toHaveLength(3);
    expect(hits[0].passage.topic).toBe("chest-pain");
    expect(hits[0].rank).toBe(1);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
    expect(hits[1].score).toBeGreaterThanOrEqual(hits[2].score);
    expect(hits[0].matched.map((term) => term.display)).toEqual(expect.arrayContaining(["chest", "pain"]));
    expect(hits[0].matched.every((term) => term.sources.every((source) => source.kind === "query"))).toBe(true);
    expect(bm25Params).toEqual({ k1: 1.5, b: 0.75 });
    expect(passageCount).toBe(guidelinePassages.length);
  });

  it("expands Finnish, Swedish, Ukrainian and Russian chest-pain words into English concept terms", () => {
    for (const query of ["rintakipu", "Hänellä on rintakipua", "bröstsmärta", "біль у грудях", "боль в груди"]) {
      const [top] = retrieve(query);
      expect(top.passage.topic, query).toBe("chest-pain");
      expect(top.matched.some((term) => term.sources.some((source) => source.kind === "lexicon")), query).toBe(true);
    }
    const detailed = retrieveDetailed("rintakipu");
    expect(detailed.expansions.some((item) => item.language === "fi" && item.english.includes("chest pain"))).toBe(true);
    expect(detailed.terms.map((term) => term.display)).toEqual(expect.arrayContaining(["chest", "pain"]));
  });

  it("handles inflection through stems and multi-word triggers", () => {
    expect(retrieve("Hän ei hengitä")[0].passage.topic).toBe("cardiac-arrest");
    expect(retrieve("Mies putosi tikkailta")[0].passage.topic).toBe("fall");
    expect(retrieve("Горит квартира, много дыма")[0].passage.topic).toBe("fire");
    expect(retrieve("Pappa har fått hjärtstopp")[0].passage.topic).toBe("cardiac-arrest");
  });

  it("returns nothing, rather than a guess, when nothing matches", () => {
    expect(retrieve("zzzz qqqq")).toEqual([]);
    expect(retrieve("")).toEqual([]);
    expect(retrieve("Kauppakatu 14, Oulu")).toEqual([]);
  });

  it("counts words that describe the patient, not the problem, for less", () => {
    expect(descriptorWeight).toBeLessThan(1);
    expect(retrieve("A child fell into the lake and is not breathing")[0].passage.topic).not.toBe("missing-child");
    expect(retrieve("Lapsi on kadonnut kaupasta")[0].passage.topic).toBe("missing-child");
  });

  it("folds words and stems English consistently", () => {
    expect(foldWords("Hänellä on RINTAKIPU, п'ять")).toEqual(["hanella", "on", "rintakipu", "пять"]);
    expect(stemEnglish("breathing")).toBe(stemEnglish("breathe"));
    expect(stemEnglish("bleeding")).toBe("bleed");
    expect(stemEnglish("flames")).toBe(stemEnglish("flame"));
    expect(Object.values(lexiconSize()).every((count) => count > 5)).toBe(true);
  });
});

describe("measured evaluation of the retriever", () => {
  const evaluation = evaluateRetrieval();

  it("uses at least 40 labelled queries in five languages, half of them held out", () => {
    expect(retrievalEvalSet.length).toBeGreaterThanOrEqual(40);
    expect(tunedQueries.length).toBeGreaterThanOrEqual(20);
    expect(heldOutQueries.length).toBeGreaterThanOrEqual(20);
    expect(new Set(retrievalEvalSet.map((query) => query.lang))).toEqual(new Set(["fi", "sv", "en", "uk", "ru"]));
    const topics = new Set(guidelinePassages.map((passage) => passage.topic));
    for (const query of retrievalEvalSet) for (const topic of query.gold) expect(topics.has(topic), `${query.id}: ${topic}`).toBe(true);
  });

  it("reports recall@1 and recall@3 with Wilson intervals for both halves", () => {
    for (const metrics of [evaluation.tuned, evaluation.heldOut, evaluation.all]) {
      expect(metrics.recallAt3.value).toBeGreaterThanOrEqual(metrics.recallAt1.value);
      for (const proportion of [metrics.recallAt1, metrics.recallAt3]) {
        expect(proportion.low).toBeLessThanOrEqual(proportion.value + 1e-9);
        expect(proportion.high + 1e-9).toBeGreaterThanOrEqual(proportion.value);
      }
    }
    expect(evaluation.all.queries).toBe(retrievalEvalSet.length);
    expect(evaluation.byLanguage.map((item) => item.lang).sort()).toEqual(["en", "fi", "ru", "sv", "uk"]);
  });

  it("finds a correct passage for most held-out statements", () => {
    expect(evaluation.heldOut.recallAt1.value).toBeGreaterThanOrEqual(0.8);
    expect(evaluation.heldOut.recallAt3.value).toBeGreaterThanOrEqual(0.9);
  });
});
