// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng.js";
import { channelConditions, type Recogniser } from "./channel.js";
import { generateCorpus } from "./corpus.js";
import { analyse, processUtterance, scoreEntities } from "./pipeline.js";
import type { FlaggedEntity } from "./uncertainty.js";
import type { ChannelToken, TruthEntity } from "./types.js";

const flaggedEntity = (overrides: Partial<FlaggedEntity>): FlaggedEntity => ({
  kind: "phone", value: "358405550112", span: "040 555 0112", start: 0, end: 12, plausible: true,
  flag: "ok", reasons: [], minConfidence: 0.9, ...overrides
});

const truth: TruthEntity[] = [
  { kind: "phone", value: "358405550112", span: "040 555 0112" },
  { kind: "age", value: "58", span: "58-vuotias" }
];

describe("scoring entities against what the caller said", () => {
  it("counts a matching entity as correct, flagged or not", () => {
    const { scored, spurious } = scoreEntities(truth, [
      flaggedEntity({}), flaggedEntity({ kind: "age", value: "58", flag: "needs-readback", reasons: ["low-confidence"] })
    ]);
    expect(scored.map((entity) => [entity.outcome, entity.flagged, entity.silent, entity.caught])).toEqual([
      ["correct", false, false, false], ["correct", true, false, false]
    ]);
    expect(spurious).toEqual([]);
  });

  it("separates a silent error (wrong, not flagged) from a caught one (wrong, flagged)", () => {
    const { scored } = scoreEntities(truth, [
      flaggedEntity({ value: "358405550113" }),
      flaggedEntity({ kind: "age", value: "59", flag: "needs-readback", reasons: ["digit-doubt"] })
    ]);
    expect(scored[0]).toMatchObject({ outcome: "wrong", flagged: false, silent: true, caught: false });
    expect(scored[1]).toMatchObject({ outcome: "wrong", flagged: true, silent: false, caught: true });
    expect(scored[0].extracted?.value).toBe("358405550113");
  });

  it("treats an entity that was not extracted as a visible gap, never a silent error", () => {
    const { scored } = scoreEntities(truth, []);
    expect(scored.every((entity) => entity.outcome === "missing" && !entity.silent && !entity.caught && !entity.flagged)).toBe(true);
  });

  it("prefers the matching candidate and reports the others as spurious", () => {
    const wrongFirst = flaggedEntity({ value: "358445550000", start: 0 });
    const right = flaggedEntity({ start: 20 });
    const { scored, spurious } = scoreEntities([truth[0]], [wrongFirst, right]);
    expect(scored[0]).toMatchObject({ outcome: "correct", extracted: right });
    expect(spurious).toEqual([wrongFirst]);
  });

  it("reports an entity of a kind the caller never said as spurious", () => {
    const { spurious } = scoreEntities([truth[0]], [flaggedEntity({}), flaggedEntity({ kind: "age", value: "4" })]);
    expect(spurious.map((entity) => entity.kind)).toEqual(["age"]);
  });
});

describe("processing an utterance", () => {
  const perfect: Recogniser = ({ utterance }) => {
    const tokens: ChannelToken[] = utterance.reference.toLowerCase().match(/[\p{L}\p{N}+']+/gu)!.map((text) => ({
      text, confidence: 0.99, corrupted: false, refIndex: -1
    }));
    return { text: tokens.map((token) => token.text).join(" "), tokens };
  };

  it("recovers every entity of every clean call through a perfect recogniser", () => {
    for (const call of generateCorpus({ seed: 8, callsPerLanguage: 20 })) {
      for (const utterance of call.utterances) {
        const result = processUtterance({
          utterance, lang: call.lang, condition: channelConditions[0], rng: createRng(1), recogniser: perfect
        });
        expect(result.scored.every((entity) => entity.outcome === "correct" && !entity.flagged), utterance.reference).toBe(true);
        expect(result.wer.wer).toBe(0);
        expect(result.spurious).toEqual([]);
      }
    }
  });

  it("scores a degraded utterance consistently with its transcript", () => {
    const [call] = generateCorpus({ seed: 8, callsPerLanguage: 1, languages: ["fi"] });
    const utterance = call.utterances[2];
    const result = processUtterance({ utterance, lang: "fi", condition: channelConditions[3], rng: createRng(4) });
    expect(result.utterance).toBe(utterance);
    expect(result.entities).toEqual(analyse(result.recognised, "fi"));
    expect(result.scored).toHaveLength(utterance.entities.length);
    for (const entity of result.scored) {
      expect(entity.flagged).toBe(entity.extracted?.flag === "needs-readback");
      expect(entity.silent).toBe(entity.outcome === "wrong" && !entity.flagged);
    }
  });
});
