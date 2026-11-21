// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng.js";
import {
  adaptRecognisedWords, assumedChannelRecogniser, assumedStudioWer, buildConditions, channelAssumptionsNote,
  channelConditions, defaultChannelAssumptions, degrade, type ChannelCondition, type ChannelOperationType
} from "./channel.js";
import { generateCorpus, type SyntheticUtterance } from "./corpus.js";
import { corpusLanguages, perLanguage, type CorpusLang } from "./types.js";
import { tokenize, wordErrorRate } from "./wer.js";

const corpus = generateCorpus({ seed: 21, callsPerLanguage: 200 });
const utterancesOf = (lang: CorpusLang): SyntheticUtterance[] =>
  corpus.filter((call) => call.lang === lang).flatMap((call) => call.utterances);
const condition = (id: ChannelCondition["id"]): ChannelCondition => channelConditions.find((entry) => entry.id === id)!;
const recognise = (utterance: SyntheticUtterance, lang: CorpusLang, entry: ChannelCondition, label = "") =>
  assumedChannelRecogniser({ utterance, lang, condition: entry, rng: createRng(`test:${label}:${utterance.id}:${entry.id}`) });

describe("channel conditions", () => {
  it("defines the four conditions with assumed, scaled word error rates", () => {
    expect(channelConditions.map((entry) => entry.id)).toEqual(["studio", "telephony-8k", "noisy-street", "overlap-crying"]);
    expect(channelConditions.map((entry) => entry.narrowband)).toEqual([false, true, true, true]);
    for (const lang of corpusLanguages) {
      const studio = condition("studio").targetWer[lang];
      expect(studio).toBeGreaterThanOrEqual(0.04);
      expect(studio).toBeLessThanOrEqual(0.09);
      expect(condition("telephony-8k").targetWer[lang]).toBeCloseTo(studio * 1.8, 10);
      expect(condition("noisy-street").targetWer[lang]).toBeCloseTo(studio * 3, 10);
      expect(condition("overlap-crying").targetWer[lang]).toBeCloseTo(studio * 4, 10);
    }
  });

  it("assumes Arabic and Ukrainian are harder than Finnish and English", () => {
    expect(assumedStudioWer.ar).toBeGreaterThan(assumedStudioWer.fi);
    expect(assumedStudioWer.uk).toBeGreaterThan(assumedStudioWer.fi);
    expect(assumedStudioWer.ar).toBeGreaterThan(assumedStudioWer.en);
    expect(assumedStudioWer.uk).toBeGreaterThan(assumedStudioWer.en);
  });

  it("carries the documented defaults for entity multiplier and confidence behaviour", () => {
    for (const entry of channelConditions) {
      expect(entry.entityErrorMultiplier).toBe(2);
      expect(entry.confidence).toEqual({ errorRecall: 0.7, falseAlarm: 0.08 });
      expect(entry.label.length).toBeGreaterThan(3);
      expect(entry.description.length).toBeGreaterThan(20);
    }
  });

  it("states plainly that the values are assumptions, not published measurements", () => {
    expect(channelAssumptionsNote).toMatch(/No per-condition word error rate for real 112 audio is published/);
    expect(channelAssumptionsNote).toMatch(/ASSUMPTIONS/);
    expect(channelAssumptionsNote).toMatch(/pilot/);
  });

  it("rebuilds the conditions from editable assumptions", () => {
    const rebuilt = buildConditions({
      ...defaultChannelAssumptions, studioScale: 2, telephonyMultiplier: 2, entityErrorMultiplier: 3, errorRecall: 0.5
    });
    expect(rebuilt[0].targetWer.fi).toBeCloseTo(0.12, 10);
    expect(rebuilt[1].targetWer.fi).toBeCloseTo(0.24, 10);
    expect(rebuilt[3].targetWer.fi).toBeCloseTo(0.48, 10);
    expect(rebuilt.every((entry) => entry.entityErrorMultiplier === 3 && entry.confidence.errorRecall === 0.5)).toBe(true);
  });
});

describe("degrade", () => {
  it("is deterministic for the same stream and differs between streams", () => {
    const utterance = corpus[0].utterances[2];
    const first = degrade(utterance.reference, "fi", condition("noisy-street"), createRng(5));
    const second = degrade(utterance.reference, "fi", condition("noisy-street"), createRng(5));
    expect(second).toEqual(first);
    const outputs = new Set(Array.from({ length: 12 }, (_unused, seed) =>
      degrade(utterance.reference, "fi", condition("noisy-street"), createRng(seed)).text));
    expect(outputs.size).toBeGreaterThan(3);
  });

  it("draws fresh errors when called repeatedly with one generator", () => {
    const rng = createRng(1);
    const reference = corpus[0].utterances[2].reference;
    const outputs = new Set(Array.from({ length: 10 }, () => degrade(reference, "fi", condition("noisy-street"), rng).text));
    expect(outputs.size).toBeGreaterThan(3);
  });

  it("returns text equal to the tokens joined and tokens that are single words", () => {
    for (const lang of corpusLanguages) {
      for (const utterance of utterancesOf(lang).slice(0, 150)) {
        const result = recognise(utterance, lang, condition("overlap-crying"));
        expect(result.text).toBe(result.tokens.map((token) => token.text).join(" "));
        expect(tokenize(result.text), result.text).toEqual(result.tokens.map((token) => token.text));
        for (const token of result.tokens) {
          expect(token.confidence).toBeGreaterThanOrEqual(0.2);
          expect(token.confidence).toBeLessThanOrEqual(0.995);
        }
      }
    }
  });

  it("leaves a zero-error channel untouched", () => {
    const perfect: ChannelCondition = { ...condition("studio"), targetWer: perLanguage(() => 0) };
    const utterance = corpus[3].utterances[1];
    const result = degrade(utterance.reference, "fi", perfect, createRng(1));
    expect(result.tokens.map((token) => token.text)).toEqual(tokenize(utterance.reference));
    expect(result.operations).toEqual([]);
    expect(result.tokens.every((token) => !token.corrupted)).toBe(true);
  });

  it("returns nothing for an empty reference", () => {
    expect(degrade("", "en", condition("overlap-crying"), createRng(1))).toMatchObject({ text: "", tokens: [], operations: [] });
  });

  it("scores number words per digit and keeps the token confidence at the weakest digit", () => {
    let numberTokens = 0;
    for (const utterance of utterancesOf("fi").filter((entry) => entry.topic === "contact").slice(0, 120)) {
      for (const token of recognise(utterance, "fi", condition("noisy-street")).tokens) {
        if (!/\d/.test(token.text)) {
          expect(token.digitConfidence).toBeUndefined();
          continue;
        }
        numberTokens += 1;
        expect(token.digitConfidence).toHaveLength(token.text.replace(/\D/g, "").length);
        expect(Math.min(...token.digitConfidence!)).toBe(token.confidence);
      }
    }
    expect(numberTokens).toBeGreaterThan(200);
  });
});

describe("realised word error rate tracks the assumed target", () => {
  for (const lang of corpusLanguages) {
    it(`within 2.5 percentage points for ${lang} in every condition (600 utterances)`, () => {
      const utterances = utterancesOf(lang);
      expect(utterances.length).toBeGreaterThanOrEqual(300);
      for (const entry of channelConditions) {
        let errors = 0;
        let words = 0;
        for (const utterance of utterances) {
          const result = recognise(utterance, lang, entry);
          const score = wordErrorRate(tokenize(utterance.reference), result.tokens.map((token) => token.text));
          errors += score.substitutions + score.deletions + score.insertions;
          words += score.refWords;
        }
        expect(Math.abs(errors / words - entry.targetWer[lang]), `${lang} ${entry.id}`).toBeLessThan(0.025);
      }
    });
  }

  it("still tracks a high injected WER of 50 percent", () => {
    const heavy: ChannelCondition = { ...condition("telephony-8k"), targetWer: perLanguage(() => 0.5) };
    let errors = 0;
    let words = 0;
    for (const utterance of utterancesOf("en")) {
      const score = wordErrorRate(tokenize(utterance.reference), recognise(utterance, "en", heavy).tokens.map((token) => token.text));
      errors += score.substitutions + score.deletions + score.insertions;
      words += score.refWords;
    }
    expect(Math.abs(errors / words - 0.5)).toBeLessThan(0.03);
  });
});

describe("digits and names are more error-prone than function words", () => {
  /** Compared within utterances that carry facts: the error budget is calibrated per utterance. */
  const touchRates = (entry: ChannelCondition) => {
    const counts = { entity: { touched: 0, total: 0 }, other: { touched: 0, total: 0 } };
    for (const lang of corpusLanguages) {
      for (const utterance of utterancesOf(lang)) {
        const result = recognise(utterance, lang, entry);
        if (!result.entityWords.some(Boolean)) continue;
        const touched = new Set(result.operations.filter((operation) => operation.type !== "cross-talk" && operation.type !== "insertion")
          .map((operation) => operation.refIndex));
        result.entityWords.forEach((isEntity, index) => {
          const bucket = isEntity ? counts.entity : counts.other;
          bucket.total += 1;
          if (touched.has(index)) bucket.touched += 1;
        });
      }
    }
    return { entity: counts.entity.touched / counts.entity.total, other: counts.other.touched / counts.other.total };
  };

  it("corrupts entity words about twice as often with the default multiplier", () => {
    const rates = touchRates(condition("telephony-8k"));
    expect(rates.entity / rates.other).toBeGreaterThan(1.7);
    expect(rates.entity / rates.other).toBeLessThan(2.5);
  });

  it("treats entity and other words alike when the multiplier is 1, and follows larger multipliers", () => {
    const flat = touchRates(buildConditions({ ...defaultChannelAssumptions, entityErrorMultiplier: 1 })[1]);
    expect(flat.entity / flat.other).toBeGreaterThan(0.8);
    expect(flat.entity / flat.other).toBeLessThan(1.3);
    const steep = touchRates(buildConditions({ ...defaultChannelAssumptions, entityErrorMultiplier: 4 })[1]);
    expect(steep.entity / steep.other).toBeGreaterThan(3.2);
  });
});

describe("error types", () => {
  const seen = (entry: ChannelCondition): Map<ChannelOperationType, number> => {
    const counts = new Map<ChannelOperationType, number>();
    for (const lang of corpusLanguages) {
      for (const utterance of utterancesOf(lang)) {
        for (const operation of recognise(utterance, lang, entry).operations) {
          counts.set(operation.type, (counts.get(operation.type) ?? 0) + 1);
        }
      }
    }
    return counts;
  };

  it("produces every error type under overlap and crying", () => {
    const counts = seen(condition("overlap-crying"));
    for (const type of ["substitution", "deletion", "insertion", "merge", "split", "truncation", "cross-talk"] as const) {
      expect(counts.get(type) ?? 0, type).toBeGreaterThan(5);
    }
  });

  it("never injects cross-talk outside the overlap condition", () => {
    for (const id of ["studio", "telephony-8k", "noisy-street"] as const) expect(seen(condition(id)).get("cross-talk")).toBeUndefined();
  });

  it("makes digit substitutions look-alike edits and merges concatenate digit groups", () => {
    let substitutions = 0;
    let merges = 0;
    let splits = 0;
    for (const utterance of utterancesOf("fi").filter((entry) => entry.topic === "contact")) {
      for (const operation of recognise(utterance, "fi", condition("overlap-crying")).operations) {
        if (operation.type === "substitution" && /^\+?\d+$/.test(operation.from ?? "")) {
          substitutions += 1;
          const from = operation.from!;
          const to = operation.to!;
          expect(to).not.toBe(from);
          expect(to).toHaveLength(from.length);
          const changed = Array.from(from).filter((char, index) => char !== to[index]).length;
          expect(changed).toBeLessThanOrEqual(2);
        }
        if (operation.type === "merge") {
          merges += 1;
          expect(operation.to).toBe(operation.from!.replace(" ", ""));
        }
        if (operation.type === "split") {
          splits += 1;
          expect(operation.to!.replace(" ", "")).toBe(operation.from);
        }
      }
    }
    expect(substitutions).toBeGreaterThan(30);
    expect(merges).toBeGreaterThan(3);
    expect(splits).toBeGreaterThan(2);
  });

  it("cuts the tail of an utterance and reports the removed words", () => {
    const heavy = buildConditions({ ...defaultChannelAssumptions, noisyMultiplier: 6 })[2];
    let cut = 0;
    for (const utterance of utterancesOf("en")) {
      const result = recognise(utterance, "en", heavy);
      const truncation = result.operations.find((operation) => operation.type === "truncation");
      if (!truncation) continue;
      cut += 1;
      const reference = tokenize(utterance.reference);
      expect(truncation.from).toBe(reference.slice(truncation.refIndex).join(" "));
      expect(result.tokens.every((token) => token.refIndex < truncation.refIndex)).toBe(true);
    }
    expect(cut).toBeGreaterThan(5);
  });

  it("marks hallucinated words with refIndex -1 and corrupted words as corrupted", () => {
    for (const utterance of utterancesOf("sv").slice(0, 200)) {
      const result = recognise(utterance, "sv", condition("overlap-crying"));
      const inserted = result.operations.filter((operation) => operation.type === "insertion" || operation.type === "cross-talk");
      const hallucinated = result.tokens.filter((token) => token.refIndex === -1);
      expect(hallucinated.length).toBeGreaterThanOrEqual(inserted.length);
      expect(hallucinated.every((token) => token.corrupted)).toBe(true);
    }
  });
});

describe("confidence model", () => {
  const sample = (entry: ChannelCondition) => {
    const tallies = { corrupted: { low: 0, total: 0 }, correct: { low: 0, total: 0 } };
    for (const lang of corpusLanguages) {
      for (const utterance of utterancesOf(lang)) {
        for (const token of recognise(utterance, lang, entry).tokens) {
          const bucket = token.corrupted ? tallies.corrupted : tallies.correct;
          bucket.total += 1;
          if (token.confidence < 0.6) bucket.low += 1;
        }
      }
    }
    return { recall: tallies.corrupted.low / tallies.corrupted.total, falseAlarm: tallies.correct.low / tallies.correct.total, tallies };
  };

  it("gives corrupted words low confidence with probability errorRecall and correct words with falseAlarm", () => {
    const { recall, falseAlarm, tallies } = sample(condition("noisy-street"));
    expect(tallies.corrupted.total).toBeGreaterThan(1000);
    expect(Math.abs(recall - 0.7)).toBeLessThan(0.04);
    expect(Math.abs(falseAlarm - 0.08)).toBeLessThan(0.01);
  });

  it("follows edited recall and false-alarm settings", () => {
    const blind = buildConditions({ ...defaultChannelAssumptions, errorRecall: 0.2, falseAlarm: 0.3 })[2];
    const { recall, falseAlarm } = sample(blind);
    expect(Math.abs(recall - 0.2)).toBeLessThan(0.05);
    expect(Math.abs(falseAlarm - 0.3)).toBeLessThan(0.02);
  });

  it("keeps uncertain words (0.20 to 0.58) and confident words (0.60 to 0.995) in separate bands", () => {
    let uncertain = 0;
    for (const utterance of utterancesOf("fi").slice(0, 100)) {
      for (const token of recognise(utterance, "fi", condition("noisy-street")).tokens) {
        expect(token.confidence <= 0.58 || token.confidence >= 0.6, String(token.confidence)).toBe(true);
        if (token.confidence < 0.6) uncertain += 1;
      }
    }
    expect(uncertain).toBeGreaterThan(20);
  });
});

describe("entity words", () => {
  it("uses digits and capitalised mid-sentence names when no spans are given", () => {
    const flags = (text: string) => degrade(text, "fi", condition("studio"), createRng(1)).entityWords;
    expect(flags("Olen Mannerheimintiellä numero 20, Helsingissä.")).toEqual([false, true, false, true, true]);
    expect(flags("Aurakatu 12, Turku.")).toEqual([true, true, true]);
    expect(flags("Osoite on Aurakatu 12.")).toEqual([false, false, true, true]);
  });

  it("uses the fact spans of the utterance but not the incident cue", () => {
    const [incident, address] = corpus[0].utterances;
    const degradedAddress = degrade(address.reference, "fi", condition("studio"), createRng(1), {
      entitySpans: address.entities.map((entity) => entity.span)
    });
    expect(degradedAddress.entityWords.filter(Boolean).length).toBeGreaterThanOrEqual(3);
    expect(degrade(incident.reference, "fi", condition("studio"), createRng(1), { entitySpans: [] }).entityWords.some(Boolean)).toBe(false);
  });

  it("gives the multiplier to digits and names inside a span, not to the words around them", () => {
    const flags = (text: string, lang: CorpusLang, ...spans: string[]) =>
      degrade(text, lang, condition("studio"), createRng(1), { entitySpans: spans }).entityWords;
    expect(flags("Potilas on 58-vuotias.", "fi", "58-vuotias")).toEqual([false, false, true, false]);
    expect(flags("Olen Aurakadulla numero 12 Turussa.", "fi", "Aurakadulla numero 12 Turussa")).toEqual([false, true, false, true, true]);
    expect(flags("Мы на улице Ауракату, дом 12, в Турку.", "ru", "Ауракату, дом 12, в Турку"))
      .toEqual([false, false, false, true, false, true, false, true]);
    expect(flags("العنوان شارع أوراكاتو رقم 12 في توركو.", "ar", "أوراكاتو رقم 12 في توركو"))
      .toEqual([false, false, true, false, true, false, true]);
  });
});

describe("sweeping the injected error rate", () => {
  it("adds errors monotonically when the same streams are reused", () => {
    const utterances = utterancesOf("fi").slice(0, 300);
    const realised = [0.05, 0.15, 0.3, 0.45].map((target) => {
      const entry: ChannelCondition = { ...condition("telephony-8k"), targetWer: perLanguage(() => target) };
      let errors = 0;
      let words = 0;
      for (const utterance of utterances) {
        const score = wordErrorRate(tokenize(utterance.reference),
          assumedChannelRecogniser({ utterance, lang: "fi", condition: entry, rng: createRng(utterance.id) }).tokens.map((token) => token.text));
        errors += score.substitutions + score.deletions + score.insertions;
        words += score.refWords;
      }
      return errors / words;
    });
    expect(realised).toEqual([...realised].sort((a, b) => a - b));
  });
});

describe("recogniser swap point", () => {
  it("adapts word-level recogniser output with confidences", () => {
    const adapted = adaptRecognisedWords([
      { text: "Numeroni", confidence: 0.93 },
      { text: "040-555", confidence: 0.64 },
      { text: "0112.", confidence: 0.41 }
    ]);
    expect(adapted.text).toBe("numeroni 040 555 0112");
    expect(adapted.tokens.map((token) => token.confidence)).toEqual([0.93, 0.64, 0.64, 0.41]);
    expect(adapted.tokens[3].digitConfidence).toEqual([0.41, 0.41, 0.41, 0.41]);
    expect(adapted.tokens[0].digitConfidence).toBeUndefined();
    expect(adapted.tokens.every((token) => !token.corrupted && token.refIndex === -1)).toBe(true);
  });
});
