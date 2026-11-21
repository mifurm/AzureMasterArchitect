// @vitest-environment node

import { describe, expect, it } from "vitest";
import type { ResilienceState, StageResult } from "./contract.js";
import {
  advanceTimeline, anyFaultActive, emptyTimeline, isTurnDegraded, operationalPlaneVerdict, timeToDegradeMs, timeToRecoverMs,
  type FaultTimeline, type TimelineEvent
} from "./evidence.js";
import { operationalPlaneUp } from "./topology.js";

const stage = (status: StageResult["status"]): StageResult => ({
  name: "asr", hub: "A", status, latencyMs: 1, breakerState: "closed", attempts: 1, failedOverFrom: null, finishedAt: 0, message: ""
});

const replay = (events: TimelineEvent[]): FaultTimeline => events.reduce(advanceTimeline, emptyTimeline);

describe("operational plane verdict", () => {
  it("asserts nothing without a response", () => {
    expect(operationalPlaneVerdict([])).toEqual({ status: "unknown", checked: 0 });
  });

  it("is up only if every response in the window says all three planes are up", () => {
    expect(operationalPlaneVerdict([operationalPlaneUp, operationalPlaneUp])).toEqual({ status: "up", checked: 2 });
    expect(operationalPlaneVerdict([operationalPlaneUp, { ...operationalPlaneUp, erica: "down" }])).toEqual({ status: "down", checked: 2 });
  });
});

describe("evidence helpers", () => {
  it("treats failed and degraded stages as a degraded turn but not stages skipped by design", () => {
    expect(isTurnDegraded({ stages: [stage("ok"), stage("skipped")] })).toBe(false);
    expect(isTurnDegraded({ stages: [stage("ok"), stage("degraded")] })).toBe(true);
    expect(isTurnDegraded({ stages: [stage("failed")] })).toBe(true);
  });

  it("detects an injected fault from the state", () => {
    const dependency = (mode: ResilienceState["dependencies"][number]["mode"]) =>
      ({ hub: "A", dependency: "asr", mode, breaker: { state: "closed" } }) as ResilienceState["dependencies"][number];
    expect(anyFaultActive({ wan: "up", dependencies: [dependency("ok")] })).toBe(false);
    expect(anyFaultActive({ wan: "up", dependencies: [dependency("ok"), dependency("flaky")] })).toBe(true);
    expect(anyFaultActive({ wan: "down", dependencies: [dependency("ok")] })).toBe(true);
  });
});

describe("fault timeline", () => {
  it("measures time to degrade and time to recover from server timestamps", () => {
    const timeline = replay([
      { type: "faults", at: 1_000, active: true, callLive: true },
      { type: "turn", startedAt: 900, completedAt: 1_100, degraded: true },
      { type: "turn", startedAt: 1_200, completedAt: 1_500, degraded: true },
      { type: "turn", startedAt: 2_400, completedAt: 2_600, degraded: true },
      { type: "faults", at: 3_000, active: false, callLive: true },
      { type: "turn", startedAt: 3_100, completedAt: 3_300, degraded: true },
      { type: "turn", startedAt: 3_500, completedAt: 3_700, degraded: false }
    ]);
    expect(timeToDegradeMs(timeline)).toBe(500);
    expect(timeToRecoverMs(timeline)).toBe(700);
  });

  it("ignores repeated observations of the same open episode", () => {
    const once = replay([{ type: "faults", at: 1_000, active: true, callLive: true }]);
    const polled = advanceTimeline(once, { type: "faults", at: 4_000, active: true, callLive: true });
    expect(polled).toBe(once);
    expect(advanceTimeline(emptyTimeline, { type: "faults", at: 5, active: false, callLive: true })).toBe(emptyTimeline);
  });

  it("does not claim a number when the call was not live at the moment of injection or clearing", () => {
    const idle = replay([
      { type: "faults", at: 1_000, active: true, callLive: false },
      { type: "turn", startedAt: 9_000, completedAt: 9_200, degraded: true },
      { type: "faults", at: 12_000, active: false, callLive: false },
      { type: "turn", startedAt: 12_500, completedAt: 12_700, degraded: false }
    ]);
    expect(timeToDegradeMs(idle)).toBeNull();
    expect(timeToRecoverMs(idle)).toBeNull();
  });

  it("reports no recovery when the fault never touched the call", () => {
    const harmless = replay([
      { type: "faults", at: 1_000, active: true, callLive: true },
      { type: "turn", startedAt: 1_100, completedAt: 1_200, degraded: false },
      { type: "faults", at: 2_000, active: false, callLive: true },
      { type: "turn", startedAt: 2_100, completedAt: 2_200, degraded: false }
    ]);
    expect(timeToDegradeMs(harmless)).toBeNull();
    expect(timeToRecoverMs(harmless)).toBeNull();
  });

  it("starts a fresh episode when a new fault follows a cleared one", () => {
    const timeline = replay([
      { type: "faults", at: 1_000, active: true, callLive: true },
      { type: "turn", startedAt: 1_100, completedAt: 1_300, degraded: true },
      { type: "faults", at: 2_000, active: false, callLive: true },
      { type: "turn", startedAt: 2_100, completedAt: 2_300, degraded: false },
      { type: "faults", at: 5_000, active: true, callLive: true }
    ]);
    expect(timeline).toEqual({ ...emptyTimeline, injectedAt: 5_000, injectedLive: true });
    expect(timeToDegradeMs(timeline)).toBeNull();
  });
});
