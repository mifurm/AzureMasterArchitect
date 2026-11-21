// @vitest-environment node

import { describe, expect, it } from "vitest";
import type { DependencyState } from "../../../shared/ministry/resilience/contract";
import { breakerText, breakerTone, remainingCooldownMs } from "./breaker";

const dependency = (state: DependencyState["breaker"]["state"], cooldownRemainingMs: number | null): DependencyState => ({
  hub: "A", dependency: "asr", mode: "fail",
  breaker: { state, consecutiveFailures: 3, openedAt: null, lastFailureAt: null, lastSuccessAt: null, cooldownRemainingMs }
});

describe("breaker presentation", () => {
  it("counts the cooldown down from the moment the snapshot arrived, and never below zero", () => {
    const open = dependency("open", 4_000);
    expect(remainingCooldownMs(open, 10_000, 10_000)).toBe(4_000);
    expect(remainingCooldownMs(open, 11_500, 10_000)).toBe(2_500);
    expect(remainingCooldownMs(open, 20_000, 10_000)).toBe(0);
    expect(remainingCooldownMs(open, 9_950, 10_000)).toBe(4_000);
    expect(remainingCooldownMs(dependency("closed", null), 11_000, 10_000)).toBeNull();
    expect(remainingCooldownMs(undefined, 11_000, 10_000)).toBeNull();
  });

  it("calls an open circuit whose cooldown has elapsed a pending half-open probe", () => {
    expect(breakerTone(dependency("open", 4_000), 2_500)).toBe("open");
    expect(breakerTone(dependency("open", 4_000), 0)).toBe("probe");
    expect(breakerTone(dependency("half-open", null), null)).toBe("half-open");
    expect(breakerTone(dependency("closed", null), null)).toBe("closed");
    expect(breakerTone(undefined, null)).toBe("unknown");
  });

  it("words each state for the operator, with the live countdown", () => {
    expect(breakerText("open", 2_460)).toBe("open, probe in 2.5 s");
    expect(breakerText("probe", 0)).toBe("half-open, probe on next call");
    expect(breakerText("closed", null)).toBe("closed");
    expect(breakerText("unknown", null)).toBe("no data");
  });
});
