// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng.js";
import { assumedChannelRecogniser, channelConditions } from "./channel.js";
import { generateCorpus } from "./corpus.js";
import { extractEntities } from "./extract.js";
import { defaultFlagPolicy, flagEntities, policySummary } from "./uncertainty.js";
import type { ChannelToken, ExtractedEntity } from "./types.js";

const token = (text: string, confidence = 0.95, digitConfidence?: number[]): ChannelToken => ({
  text, confidence, corrupted: false, refIndex: -1, ...(digitConfidence ? { digitConfidence } : {})
});
const textOf = (tokens: readonly ChannelToken[]) => tokens.map((entry) => entry.text).join(" ");
const flagged = (tokens: ChannelToken[], lang: "fi" | "en" = "fi", policy = defaultFlagPolicy) =>
  flagEntities(extractEntities(textOf(tokens), lang), tokens, policy);

describe("default policy", () => {
  it("is the documented one", () => {
    expect(defaultFlagPolicy).toEqual({ tokenConfidence: 0.6, digitConfidence: 0.7, flagUnaligned: true, flagImplausible: true });
    expect(policySummary(defaultFlagPolicy).join(" ")).toMatch(/0\.60.*0\.70/);
  });
});

describe("flagging entities for read-back", () => {
  const phone = (confidences: number[], digitConfidence?: (number[] | undefined)[]) =>
    ["numeroni", "on", "040", "555", "0112"].map((text, index) =>
      token(text, index < 2 ? 0.95 : confidences[index - 2], index >= 2 ? digitConfidence?.[index - 2] : undefined));

  it("leaves a confident, well-formed entity alone", () => {
    const [entity] = flagged(phone([0.95, 0.95, 0.95]));
    expect(entity).toMatchObject({ kind: "phone", flag: "ok", reasons: [], minConfidence: 0.95, doubtfulDigitIndexes: [] });
  });

  it("flags an entity when any covered word is below the word threshold", () => {
    const [entity] = flagged(["Hän", "on", "58", "vuotias"].map((text, index) => token(text, index === 3 ? 0.55 : 0.95)));
    expect(entity).toMatchObject({ kind: "age", flag: "needs-readback", reasons: ["low-confidence"], minConfidence: 0.55 });
  });

  it("holds digits to the stricter 0.7 threshold, but only for entities with digits", () => {
    const [entity] = flagged(phone([0.95, 0.65, 0.95]));
    expect(entity.flag).toBe("needs-readback");
    expect(entity.reasons).toEqual(["digit-doubt"]);
    const [incident] = flagged(["hän", "ei", "hengitä"].map((text) => token(text, 0.65)));
    expect(incident).toMatchObject({ kind: "incident", flag: "ok" });
  });

  it("flags a doubtful house number", () => {
    const tokens = ["osoite", "on", "Aurakatu", "12", "Turku"].map((text) => token(text)).map((entry) =>
      entry.text === "12" ? { ...entry, confidence: 0.66 } : entry);
    const [address] = flagged(tokens);
    expect(address).toMatchObject({ kind: "address", flag: "needs-readback", reasons: ["digit-doubt"] });
  });

  it("marks the doubtful digit of a phone number", () => {
    const [entity] = flagged(phone([0.95, 0.95, 0.4], [undefined, undefined, [0.96, 0.4, 0.95, 0.97]]));
    expect(entity.doubtfulDigitIndexes).toEqual([7]);
    expect(entity.reasons).toContain("low-confidence");
  });

  it("marks every digit of a word when only a word-level confidence exists", () => {
    const [entity] = flagged(phone([0.95, 0.95, 0.5]));
    expect(entity.doubtfulDigitIndexes).toEqual([6, 7, 8, 9]);
  });

  it("counts digits across an international number written in groups", () => {
    const tokens = ["numeroni", "on", "+358", "40", "555", "0112"].map((text, index) =>
      index === 3 ? token(text, 0.9, [0.4, 0.95]) : token(text));
    const [entity] = flagged(tokens);
    expect(entity.doubtfulDigitIndexes).toEqual([3]);
  });

  it("flags entities that cannot be aligned to words, unless the policy says otherwise", () => {
    const orphan: ExtractedEntity = { kind: "age", value: "58", span: "58 vuotias", start: 500, end: 510, plausible: true };
    const [entity] = flagEntities([orphan], [token("a")]);
    expect(entity).toMatchObject({ flag: "needs-readback", reasons: ["unaligned"], minConfidence: null });
    expect(flagEntities([orphan], [token("a")], { ...defaultFlagPolicy, flagUnaligned: false })[0].flag).toBe("ok");
  });

  it("flags format failures and lets the policy turn that check off", () => {
    const tokens = ["numeroni", "on", "040", "0112"].map((text) => token(text));
    const [entity] = flagged(tokens);
    expect(entity).toMatchObject({ kind: "phone", plausible: false, flag: "needs-readback", reasons: ["implausible"] });
    expect(flagged(tokens, "fi", { ...defaultFlagPolicy, flagImplausible: false })[0].flag).toBe("ok");
  });

  it("honours an edited threshold", () => {
    const tokens = ["hän", "on", "58", "vuotias"].map((text) => token(text, 0.85));
    expect(flagged(tokens)[0].flag).toBe("ok");
    expect(flagged(tokens, "fi", { ...defaultFlagPolicy, tokenConfidence: 0.9, digitConfidence: 0.9 })[0].flag).toBe("needs-readback");
  });

  it("maps entity offsets onto words of a transcript with merged and split words", () => {
    const tokens = [token("numeroni"), token("on"), token("0405550112", 0.5, [0.9, 0.9, 0.9, 0.9, 0.5, 0.9, 0.9, 0.9, 0.9, 0.9])];
    const [entity] = flagged(tokens);
    expect(entity).toMatchObject({ kind: "phone", plausible: true, flag: "needs-readback" });
    expect(entity.doubtfulDigitIndexes).toEqual([4]);
  });
});

describe("flagging a degraded call end to end", () => {
  it("reports, for every extracted entity, the weakest confidence of the words it covers", () => {
    const corpus = generateCorpus({ seed: 3, callsPerLanguage: 20, languages: ["fi"] });
    const noisy = channelConditions[2];
    let checked = 0;
    for (const call of corpus) {
      for (const utterance of call.utterances) {
        const recognised = assumedChannelRecogniser({ utterance, lang: "fi", condition: noisy, rng: createRng(utterance.id) });
        for (const entity of flagEntities(extractEntities(recognised.text, "fi"), recognised.tokens)) {
          checked += 1;
          expect(entity.minConfidence).not.toBeNull();
          const lowestWord = recognised.tokens.some((entry) => entry.confidence < 0.6);
          if (entity.reasons.includes("low-confidence")) expect(lowestWord).toBe(true);
          expect(entity.flag === "needs-readback").toBe(entity.reasons.length > 0);
        }
      }
    }
    expect(checked).toBeGreaterThan(30);
  });
});
