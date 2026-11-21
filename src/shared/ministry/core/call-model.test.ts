// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  defaultAssumptions, emsAlarmDelayTargetSeconds, nationalCapacity, simulateCall, summariseCall,
  type CallAssumptions
} from "./call-model.js";
import { finnishChestPainScript, ukrainianCollapseScript } from "./scripts.js";

const withInterpreterConnect = (mode: number): CallAssumptions => ({
  ...defaultAssumptions,
  today: { ...defaultAssumptions.today, interpreterConnect: [Math.min(30, mode), mode, Math.max(300, mode)] }
});

describe("call timeline model (reference run)", () => {
  const finnish = simulateCall(finnishChestPainScript);
  const ukrainian = simulateCall(ukrainianCollapseScript);

  it("alarms earlier with assistance in both calls and never skips the human decision", () => {
    expect(finnish.assisted.alarmAtMs).toBeLessThan(finnish.today.alarmAtMs);
    expect(ukrainian.assisted.alarmAtMs).toBeLessThan(ukrainian.today.alarmAtMs);
    for (const result of [finnish, ukrainian]) {
      const approval = result.assisted.tasks.find((entry) => entry.id === "approve-alarm");
      expect(approval?.actor).toBe("operator");
      expect(approval?.endMs).toBe(result.assisted.alarmAtMs);
    }
  });

  it("keeps the domestic-language gain modest and the interpreter-call gain large", () => {
    expect(-finnish.alarmDeltaMs).toBeGreaterThan(5_000);
    expect(-finnish.alarmDeltaMs).toBeLessThan(40_000);
    expect(-ukrainian.alarmDeltaMs).toBeGreaterThan(120_000);
  });

  it("does not claim a first-information gain for a native-language operator", () => {
    expect(finnish.assisted.firstUsableInfoMs).toBe(finnish.today.firstUsableInfoMs);
    expect(ukrainian.today.firstUsableInfoMs - ukrainian.assisted.firstUsableInfoMs).toBeGreaterThan(100_000);
  });

  it("orders milestones in time and ends the record after the call", () => {
    for (const lane of [finnish.today, finnish.assisted, ukrainian.today, ukrainian.assisted]) {
      const times = lane.milestones.map((milestone) => milestone.atMs);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(lane.recordCompleteMs).toBeGreaterThan(lane.callEndMs);
      expect(lane.callEndMs).toBeGreaterThanOrEqual(lane.alarmAtMs);
    }
  });

  it("uses the AML position when it arrives first and the interpreter only on the foreign-language call", () => {
    expect(finnish.today.tasks.some((entry) => entry.id === "wait-interpreter")).toBe(false);
    expect(ukrainian.today.tasks.some((entry) => entry.id === "wait-interpreter")).toBe(true);
    const position = finnish.assisted.milestones.find((milestone) => milestone.id === "position-confirmed");
    expect(position!.atMs).toBeLessThan(finnishChestPainScript.lines.find((line) => line.id === "fi-4")!.startMs + 6_000);
  });

  it("keeps the assisted alarm within the published 2:00 EMS median target in the reference run", () => {
    expect(finnish.assisted.alarmAtMs / 1000).toBeLessThan(emsAlarmDelayTargetSeconds);
  });

  it("only counts operator-active time as operator work", () => {
    const waiting = ukrainian.today.tasks.find((entry) => entry.id === "wait-interpreter")!;
    const operatorTotal = ukrainian.today.tasks.filter((entry) => entry.actor === "operator")
      .reduce((sum, entry) => sum + entry.endMs - entry.startMs, 0);
    expect(ukrainian.today.operatorWorkMs).toBe(operatorTotal);
    expect(waiting.actor).toBe("caller");
  });
});

describe("assumption sensitivity", () => {
  it("lengthens the unassisted interpreter call when the interpreter takes longer to connect", () => {
    const fast = simulateCall(ukrainianCollapseScript, withInterpreterConnect(30));
    const slow = simulateCall(ukrainianCollapseScript, withInterpreterConnect(240));
    expect(slow.today.alarmAtMs).toBeGreaterThan(fast.today.alarmAtMs + 150_000);
    expect(slow.assisted.alarmAtMs).toBe(fast.assisted.alarmAtMs);
  });

  it("shrinks the gain when the AI pipeline is slower", () => {
    const slowAi: CallAssumptions = {
      ...defaultAssumptions,
      assisted: { ...defaultAssumptions.assisted, asrFinal: [4, 8, 12], confirmFact: [6, 9, 14] }
    };
    const base = simulateCall(finnishChestPainScript);
    const slow = simulateCall(finnishChestPainScript, slowAi);
    expect(slow.assisted.alarmAtMs).toBeGreaterThan(base.assisted.alarmAtMs);
    expect(slow.alarmDeltaMs).toBeGreaterThan(base.alarmDeltaMs);
  });
});

describe("Monte-Carlo ranges", () => {
  it("is reproducible and ordered", () => {
    const a = summariseCall(finnishChestPainScript, defaultAssumptions, { seed: 1, draws: 400 });
    const b = summariseCall(finnishChestPainScript, defaultAssumptions, { seed: 1, draws: 400 });
    expect(a).toEqual(b);
    for (const range of [a.alarmToday, a.alarmAssisted, a.alarmDelta, a.operatorWorkDelta]) {
      expect(range.p10).toBeLessThanOrEqual(range.p50);
      expect(range.p50).toBeLessThanOrEqual(range.p90);
    }
    expect(a.probabilityEarlier).toBeGreaterThan(0.7);
  });

  it("shows an honest spread rather than a point estimate", () => {
    const summary = summariseCall(finnishChestPainScript, defaultAssumptions, { seed: 2, draws: 800 });
    expect(summary.alarmDelta.p90 - summary.alarmDelta.p10).toBeGreaterThan(4_000);
    const interpreter = summariseCall(ukrainianCollapseScript, defaultAssumptions, { seed: 2, draws: 800 });
    expect(interpreter.alarmDelta.p90).toBeLessThan(-60_000);
    expect(interpreter.probabilityEarlier).toBeGreaterThan(0.99);
  });

  it("derives a national capacity range that brackets the case-study 18 FTE order of magnitude", () => {
    const summary = summariseCall(finnishChestPainScript, defaultAssumptions, { seed: 3, draws: 800 });
    const capacity = nationalCapacity(summary);
    expect(capacity.forwardedPerDay).toBeCloseTo(3794, -1);
    expect(capacity.fte.p10).toBeLessThan(capacity.fte.p50);
    expect(capacity.fte.p50).toBeLessThan(capacity.fte.p90);
    expect(capacity.fte.p50).toBeGreaterThan(8);
    expect(capacity.fte.p50).toBeLessThan(40);
  });

  it("runs 1,000 draws quickly", () => {
    const started = performance.now();
    summariseCall(ukrainianCollapseScript, defaultAssumptions, { seed: 4, draws: 1000 });
    expect(performance.now() - started).toBeLessThan(500);
  });
});
