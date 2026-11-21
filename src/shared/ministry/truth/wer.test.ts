// @vitest-environment node

import { describe, expect, it } from "vitest";
import { alignWords, characterErrorRate, tokenize, tokenizeWithOffsets, wordErrorRate } from "./wer.js";

describe("tokenisation", () => {
  it("lower-cases, strips punctuation and keeps digits and a leading plus", () => {
    expect(tokenize("Hätäkeskus, nödcentralen. Mikä on hätänä?")).toEqual(["hätäkeskus", "nödcentralen", "mikä", "on", "hätänä"]);
    expect(tokenize("+358 40 555 0112!")).toEqual(["+358", "40", "555", "0112"]);
    expect(tokenize("058-vuotias, 5.5")).toEqual(["058", "vuotias", "5", "5"]);
    expect(tokenize("a + b")).toEqual(["a", "b"]);
  });

  it("keeps apostrophes inside words, including the Ukrainian apostrophe", () => {
    expect(tokenize("Can't stop, п'ять")).toEqual(["can't", "stop", "п'ять"]);
  });

  it("handles Cyrillic and Arabic, including Arabic punctuation and combining marks", () => {
    expect(tokenize("Мій номер плюс 358.")).toEqual(["мій", "номер", "плюс", "358"]);
    expect(tokenize("الرجل فاقد الوعي، ولا يستجيب؟")).toEqual(["الرجل", "فاقد", "الوعي", "ولا", "يستجيب"]);
    expect(tokenize("مُحَمَّد")).toHaveLength(1);
  });

  it("reports offsets into the original text", () => {
    const text = "Olen Turussa.";
    const tokens = tokenizeWithOffsets(text);
    expect(tokens.map((token) => text.slice(token.start, token.end))).toEqual(["Olen", "Turussa"]);
    expect(tokens[1].text).toBe("turussa");
  });
});

describe("word alignment", () => {
  it("labels matches, substitutions, deletions and insertions with indexes", () => {
    expect(alignWords("a b c", "a c")).toEqual([
      { op: "match", ref: "a", hyp: "a", refIndex: 0, hypIndex: 0 },
      { op: "del", ref: "b", refIndex: 1 },
      { op: "match", ref: "c", hyp: "c", refIndex: 2, hypIndex: 1 }
    ]);
    expect(alignWords(["a", "b"], ["a", "x", "b"]).map((word) => word.op)).toEqual(["match", "ins", "match"]);
    expect(alignWords("a b", "a x").map((word) => word.op)).toEqual(["match", "sub"]);
  });

  it("aligns empty sequences", () => {
    expect(alignWords("", "")).toEqual([]);
    expect(alignWords("a b", "").map((word) => word.op)).toEqual(["del", "del"]);
    expect(alignWords("", "a").map((word) => word.op)).toEqual(["ins"]);
  });
});

describe("word error rate", () => {
  it("is zero for identical text regardless of case and punctuation", () => {
    expect(wordErrorRate("The cat sat.", "the CAT sat").wer).toBe(0);
  });

  it("counts a substitution and a deletion: 2 errors over 6 reference words", () => {
    const result = wordErrorRate("the cat sat on the mat", "the cat sit on mat");
    expect(result).toMatchObject({ substitutions: 1, deletions: 1, insertions: 0, refWords: 6, hypWords: 5 });
    expect(result.wer).toBeCloseTo(2 / 6, 10);
  });

  it("counts insertions against the reference length", () => {
    expect(wordErrorRate("a b", "a x b").wer).toBe(0.5);
    expect(wordErrorRate("a b", "x y z a b").insertions).toBe(3);
  });

  it("scores a dropped word in a Ukrainian sentence", () => {
    const result = wordErrorRate("Мій номер плюс 358 40 555 1112.", "мій номер 358 40 555 1112");
    expect(result).toMatchObject({ substitutions: 0, deletions: 1, insertions: 0, refWords: 7 });
    expect(result.wer).toBeCloseTo(1 / 7, 10);
  });

  it("scores an Arabic letter variant as one substitution", () => {
    const result = wordErrorRate("الرجل فاقد الوعي، ولا يستجيب.", "الرجل فاقد الوعى ولا يستجيب");
    expect(result.substitutions).toBe(1);
    expect(result.wer).toBeCloseTo(0.2, 10);
  });

  it("treats a lost diacritic as a word error", () => {
    expect(wordErrorRate("Mannerheimintiellä 20", "Mannerheimintiella 20").wer).toBe(0.5);
  });

  it("scores digit and digit-merge errors as word errors", () => {
    const merged = wordErrorRate("040 555 0112", "040 5550112");
    expect(merged.substitutions + merged.deletions).toBe(2);
    expect(wordErrorRate("040 555 0112", "040 555 0412").wer).toBeCloseTo(1 / 3, 10);
  });

  it("handles empty references without dividing by zero", () => {
    expect(wordErrorRate("", "")).toMatchObject({ wer: 0, refWords: 0 });
    expect(wordErrorRate("", "x")).toMatchObject({ wer: 1, insertions: 1 });
    expect(wordErrorRate("a b", "").wer).toBe(1);
  });

  it("can exceed 100% when the transcript hallucinates", () => {
    expect(wordErrorRate("a", "x y z").wer).toBe(3);
  });

  it("is consistent with the alignment length: errors never exceed the longer sequence", () => {
    const result = wordErrorRate("one two three four five", "five four three two one");
    expect(result.substitutions + result.deletions + result.insertions).toBeLessThanOrEqual(5);
    expect(result.substitutions + result.deletions + result.insertions).toBe(4);
  });
});

describe("character error rate", () => {
  it("is the classic kitten/sitting distance of 3 over 6 characters", () => {
    expect(characterErrorRate("kitten", "sitting")).toEqual({ cer: 0.5, distance: 3, refChars: 6 });
  });

  it("works on Cyrillic and Arabic code points", () => {
    expect(characterErrorRate("привет", "привит").cer).toBeCloseTo(1 / 6, 10);
    expect(characterErrorRate("الوعي", "الوعى")).toMatchObject({ distance: 1, refChars: 5 });
  });

  it("handles empty text and ignores case and punctuation", () => {
    expect(characterErrorRate("", "").cer).toBe(0);
    expect(characterErrorRate("", "a").cer).toBe(1);
    expect(characterErrorRate("Hei, maailma!", "hei maailma").cer).toBe(0);
  });
});
