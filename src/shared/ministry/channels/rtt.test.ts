// @vitest-environment node

import { describe, expect, it } from "vitest";
import { extractEntities } from "../truth/extract.js";
import {
  buildTimeline, charsTypedAt, defaultTypingCps, detectStream, rttExamples, simulateTyping, streamExtraction, summariseAdvantage
} from "./rtt.js";

const example = (id: string) => rttExamples.find((entry) => entry.id === id)!;

describe("simulated typing", () => {
  const text = example("fi-not-breathing").text;

  it("is seeded: the same seed gives the same cadence and a different seed another", () => {
    const a = simulateTyping(text, { cps: 3.5, seed: 1 });
    const b = simulateTyping(text, { cps: 3.5, seed: 1 });
    const c = simulateTyping(text, { cps: 3.5, seed: 2 });
    expect(a.charAtMs).toEqual(b.charAtMs);
    expect(a.charAtMs).not.toEqual(c.charAtMs);
  });

  it("labels itself as simulated, runs forward in time and follows the requested speed", () => {
    const slow = simulateTyping(text, { cps: 2, seed: 7 });
    const fast = simulateTyping(text, { cps: 8, seed: 7 });
    expect(slow.source).toBe("simulated");
    expect(slow.charAtMs).toHaveLength(text.length);
    expect(slow.charAtMs.every((value, index) => index === 0 || value > slow.charAtMs[index - 1])).toBe(true);
    expect(slow.totalMs).toBeGreaterThan(fast.totalMs * 2);
    const average = slow.totalMs / text.length;
    expect(average).toBeGreaterThan(400);
    expect(average).toBeLessThan(900);
    expect(defaultTypingCps).toBe(3.5);
  });

  it("tells how much of the message has appeared at a given time", () => {
    const cadence = simulateTyping("hello world", { cps: 4, seed: 3 });
    expect(charsTypedAt(cadence, 0)).toBe(0);
    expect(charsTypedAt(cadence, cadence.totalMs)).toBe(11);
    expect(charsTypedAt(cadence, cadence.charAtMs[4])).toBe(5);
  });
});

describe("detection while typing", () => {
  it("finds the emergency indicator and the incident fact long before the message ends", () => {
    for (const id of ["fi-not-breathing", "sv-not-breathing", "en-not-breathing", "ru-not-breathing", "fi-fire"]) {
      const entry = example(id);
      const detections = detectStream(entry.text, entry.lang);
      const indicator = detections.find((item) => item.kind === "indicator");
      const incident = detections.find((item) => item.entityKind === "incident");
      expect(indicator, id).toBeDefined();
      expect(incident, id).toBeDefined();
      expect(indicator!.typedShare, id).toBeLessThan(0.35);
      expect(incident!.typedShare, id).toBeLessThan(0.35);
    }
  });

  it("counts a fact only from the prefix after which it stays detected with its final value", () => {
    const entry = example("fi-not-breathing");
    const detections = detectStream(entry.text, entry.lang);
    const phone = detections.find((item) => item.entityKind === "phone")!;
    const prefixes = (size: number) => extractEntities(entry.text.slice(0, size), entry.lang).filter((item) => item.kind === "phone").map((item) => item.value);
    const finalValue = extractEntities(entry.text, entry.lang).find((item) => item.kind === "phone")!.value;
    expect(prefixes(phone.chars)).toContain(finalValue);
    expect(prefixes(phone.chars - 1)).not.toContain(finalValue);
    for (let size = phone.chars; size <= entry.text.length; size += 1) expect(prefixes(size)).toContain(finalValue);
    expect(phone.value).toBe("040 555 0134");
  });

  it("does not depend on the typing speed: the same characters at any cadence, different seconds", () => {
    const entry = example("en-not-breathing");
    const detections = detectStream(entry.text, entry.lang);
    const slow = buildTimeline(detections, simulateTyping(entry.text, { cps: 2, seed: 4 }));
    const fast = buildTimeline(detections, simulateTyping(entry.text, { cps: 8, seed: 4 }));
    expect(slow.events.map((event) => event.chars)).toEqual(fast.events.map((event) => event.chars));
    expect(slow.emergency!.atMs).toBeGreaterThan(fast.emergency!.atMs);
  });

  it("detects nothing in a harmless message and says so, instead of inventing a finding", () => {
    const entry = example("fi-pharmacy");
    const result = streamExtraction(entry.text, simulateTyping(entry.text, { seed: 1 }), entry.lang);
    expect(result.events).toEqual([]);
    expect(result.emergency).toBeNull();
    expect(result.firstFact).toBeNull();
    expect(result.advantage.emergencyMs).toBeNull();
  });
});

describe("time advantage over waiting for the whole message", () => {
  const entry = example("fi-not-breathing");
  const result = streamExtraction(entry.text, simulateTyping(entry.text, { cps: 3.5, seed: 1 }), entry.lang);

  it("is the end of the message minus the moment of detection, for the emergency and for the first fact", () => {
    expect(result.advantage.emergencyMs).toBeCloseTo(result.endOfMessageMs - result.emergency!.atMs, 6);
    expect(result.advantage.firstFactMs).toBeCloseTo(result.endOfMessageMs - result.firstFact!.atMs, 6);
    expect(result.advantage.emergencyMs!).toBeGreaterThan(result.endOfMessageMs * 0.6);
    expect(result.allFactsMs).toBeLessThanOrEqual(result.endOfMessageMs);
  });

  it("orders events in time and spreads over simulated typists", () => {
    expect(result.events.every((event, index) => index === 0 || event.atMs >= result.events[index - 1].atMs)).toBe(true);
    const summary = summariseAdvantage(detectStream(entry.text, entry.lang), entry.text, { cps: 3.5, runs: 60, seed: 9 });
    expect(summary.runs).toBe(60);
    expect(summary.emergencyMs!.p10).toBeLessThanOrEqual(summary.emergencyMs!.p50);
    expect(summary.emergencyMs!.p50).toBeLessThanOrEqual(summary.emergencyMs!.p90);
    expect(summary.emergencyMs!.p10).toBeGreaterThan(0);
    expect(summary.endOfMessageMs.p50).toBeGreaterThan(summary.emergencyMs!.p50);
  });
});
