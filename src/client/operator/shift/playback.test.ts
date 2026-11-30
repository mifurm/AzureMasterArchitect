import { describe, expect, it } from "vitest";
import { scenarios } from "../../../server/data/scenarios";
import type { TranscriptLine } from "../../../shared/types";
import { assistLatencySeconds, dueStep, planScript, scriptEndSeconds, spokenLines, visibleTranscript } from "./playback";

const chestPain = scenarios.find(scenario => scenario.id === "fi-chest-pain")!;

describe("call playback", () => {
  const steps = planScript(chestPain);

  it("commits each step just after its last spoken word", () => {
    expect(steps.map(step => step.commitAt)).toEqual([3 + assistLatencySeconds, 15 + assistLatencySeconds, 28 + assistLatencySeconds]);
    expect(scriptEndSeconds(steps)).toBe(28 + assistLatencySeconds);
  });

  it("speaks a line only once the script clock reaches its recorded second", () => {
    expect(spokenLines(steps, 0).map(line => line.id)).toEqual(["fi-1"]);
    expect(spokenLines(steps, 10).map(line => line.id)).toEqual(["fi-1", "fi-2", "fi-3"]);
    expect(spokenLines(steps, 100)).toHaveLength(6);
  });

  it("makes the next step due only when the clock passes its commit time, one step at a time", () => {
    expect(dueStep(steps, -1, 3)).toBeUndefined();
    expect(dueStep(steps, -1, 4.2)).toBe(0);
    // The clock may jump (a throttled tab); the planner still returns the very next step, never skips one.
    expect(dueStep(steps, -1, 60)).toBe(0);
    expect(dueStep(steps, 0, 60)).toBe(1);
    expect(dueStep(steps, 2, 60)).toBeUndefined();
  });

  it("never shows a line twice once the server has committed its step", () => {
    const line = (id: string, at: number): TranscriptLine => ({ id, atSeconds: at, speaker: "Caller", original: id, confidence: 1, language: "Finnish" });
    const committed = [line("a", 0), line("operator-1", 5)];
    const spoken = [line("a", 0), line("b", 6), line("c", 9)];
    expect(visibleTranscript(committed, spoken).map(item => item.id)).toEqual(["a", "operator-1", "b", "c"]);
    expect(visibleTranscript([], spoken)).toHaveLength(3);
  });

  it("copes with a scenario step that has no lines", () => {
    expect(planScript({ steps: [{ id: "x", label: "x", transcript: [], events: [] }] })[0].commitAt).toBe(assistLatencySeconds);
  });
});
