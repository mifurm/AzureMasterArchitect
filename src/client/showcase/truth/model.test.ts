import { describe, expect, it } from "vitest";
import { buildConditions } from "../../../shared/ministry/truth/channel";
import { generateCorpus } from "../../../shared/ministry/truth/corpus";
import { entityItems, evaluateCall, findSilentError, isCatch } from "./model";

const noisy = buildConditions()[2];
const calls = generateCorpus({ seed: 112, callsPerLanguage: 12, languages: ["fi"] });

describe("call evaluation", () => {
  it("is deterministic and changes with the roll", () => {
    expect(evaluateCall(calls[0], noisy, 112, 0)).toEqual(evaluateCall(calls[0], noisy, 112, 0));
    const texts = Array.from({ length: 6 }, (_unused, roll) =>
      evaluateCall(calls[0], noisy, 112, roll).utterances.map((result) => result.recognised.text).join("|"));
    expect(new Set(texts).size).toBeGreaterThan(2);
  });

  it("keeps the totals consistent with the entity items it lists", () => {
    for (const call of calls) {
      for (let roll = 0; roll < 5; roll += 1) {
        const evaluation = evaluateCall(call, noisy, 112, roll);
        const items = evaluation.utterances.flatMap(entityItems);
        const said = items.filter((item) => item.status !== "spurious");
        const { totals } = evaluation;
        expect(totals.entities).toBe(4);
        expect(said).toHaveLength(totals.entities);
        expect(totals.correct + totals.wrong + totals.missing).toBe(totals.entities);
        expect(totals.silent + totals.catchable).toBe(totals.wrong);
        expect(items.filter((item) => item.silent)).toHaveLength(totals.silent);
        expect(items.filter((item) => item.flagged)).toHaveLength(totals.flagged);
        expect(items.every((item) => !item.silent || (item.status === "wrong" && !item.flagged))).toBe(true);
      }
    }
  });

  it("counts a read-back as a catch only when it replaces a wrong or hallucinated entity", () => {
    const items = calls.flatMap((call) => evaluateCall(call, noisy, 112, 0).utterances.flatMap(entityItems));
    expect(items.some(isCatch)).toBe(true);
    for (const item of items) {
      if (item.status === "correct" || item.status === "missing") expect(isCatch(item)).toBe(false);
      if (item.silent) expect(isCatch(item)).toBe(false);
    }
  });
});

describe("finding a silent error", () => {
  it("returns the next call and roll that contains one, searching forward from the current position", () => {
    const first = findSilentError(calls, noisy, 112, { callIndex: 0, roll: 0 })!;
    expect(first).toBeDefined();
    expect(first.callIndex !== 0 || first.roll > 0).toBe(true);
    expect(evaluateCall(calls[first.callIndex], noisy, 112, first.roll).totals.silent).toBeGreaterThan(0);

    const second = findSilentError(calls, noisy, 112, first)!;
    expect(second).not.toEqual(first);
    expect(evaluateCall(calls[second.callIndex], noisy, 112, second.roll).totals.silent).toBeGreaterThan(0);
  });

  it("returns the first such position in forward order", () => {
    const first = findSilentError(calls, noisy, 112, { callIndex: 0, roll: 0 })!;
    const firstPosition = first.roll * calls.length + first.callIndex;
    for (let position = 1; position < firstPosition; position += 1) {
      const evaluation = evaluateCall(calls[position % calls.length], noisy, 112, Math.floor(position / calls.length));
      expect(evaluation.totals.silent, `position ${position}`).toBe(0);
    }
  });

  it("gives up when nothing turns up", () => {
    expect(findSilentError([], noisy, 112, { callIndex: 0, roll: 0 })).toBeUndefined();
    expect(findSilentError(calls, noisy, 112, { callIndex: 0, roll: 0 }, 0)).toBeUndefined();
  });
});
