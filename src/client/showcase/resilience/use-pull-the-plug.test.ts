// @vitest-environment node

import { describe, expect, it } from "vitest";
import { finnishChestPainScript, ukrainianCollapseScript } from "../../../shared/ministry/core/scripts";
import { turnGapMs } from "./use-pull-the-plug";

describe("call pacing", () => {
  it("sends a turn at a fixed interval in fast mode", () => {
    expect(turnGapMs(ukrainianCollapseScript, 0, "fast", 1_200)).toBe(1_200);
    expect(turnGapMs(ukrainianCollapseScript, 4, "fast", 1_200)).toBe(1_200);
  });

  it("keeps the script's own timing in real time, so a breaker has time to open, cool down and close during one call", () => {
    const lines = ukrainianCollapseScript.lines;
    expect(turnGapMs(ukrainianCollapseScript, 0, "realtime", 1_200)).toBe(lines[1].startMs - lines[0].startMs);
    const total = lines.slice(0, -1).reduce((sum, _line, index) => sum + turnGapMs(ukrainianCollapseScript, index, "realtime", 1_200), 0);
    expect(total).toBe(lines[lines.length - 1].startMs);
    expect(total).toBeGreaterThan(30_000);
    expect(turnGapMs(finnishChestPainScript, 1, "realtime", 1_200)).toBe(finnishChestPainScript.lines[2].startMs - finnishChestPainScript.lines[1].startMs);
  });

  it("falls back to the fixed interval after the last line", () => {
    const last = ukrainianCollapseScript.lines.length - 1;
    expect(turnGapMs(ukrainianCollapseScript, last, "realtime", 1_200)).toBe(1_200);
  });
});
