// @vitest-environment node
import { describe, expect, it } from "vitest";
import { applyDistance, DISTANCE_TAIL_SEC } from "./distance.js";
import { rms } from "./levels.js";
import { whiteNoise } from "./noise.js";
import { createRng } from "./rng.js";
import { allFinite, bandPower, powerDb, spectrum } from "./testing.js";
import { SAMPLE_RATE } from "./types.js";

const SR = SAMPLE_RATE;
const db = (ratio: number) => 20 * Math.log10(ratio);

describe("applyDistance", () => {
  it("darkens, scales and lengthens by a tail of at most 0.6 s", () => {
    const x = whiteNoise(2 * SR, createRng(1)).map((v) => v * 0.5);
    const far = applyDistance(x, { lowpassHz: 1200, gain: 0.5, reverb: 0 });
    expect(far.length).toBeGreaterThan(x.length);
    expect(far.length - x.length).toBeLessThanOrEqual(0.6 * SR);
    expect(far.length - x.length).toBe(Math.round(DISTANCE_TAIL_SEC * SR));
    expect(allFinite(far)).toBe(true);

    const before = spectrum(x, SR);
    const after = spectrum(far, SR);
    const slope = (s: ReturnType<typeof spectrum>) => powerDb(bandPower(s, 3000, 12_000) / bandPower(s, 200, 800));
    expect(slope(after) - slope(before)).toBeLessThan(-25);
    const level = db(rms(far, 0.2 * SR, 1.8 * SR) / rms(x, 0.2 * SR, 1.8 * SR));
    expect(level).toBeLessThan(-6);
    expect(applyDistance(new Float32Array(0), { lowpassHz: 1200, gain: 1, reverb: 1 })).toHaveLength(Math.round(0.6 * SR));
  });

  it("the reverb wets the sound with a tail that dies away within the 0.6 s", () => {
    const click = new Float32Array(SR / 2);
    click[0] = 1;
    const wet = applyDistance(click, { lowpassHz: 8000, gain: 1, reverb: 1 });
    const dry = applyDistance(click, { lowpassHz: 8000, gain: 1, reverb: 0 });
    const tail = (x: Float32Array, from: number, to: number) => rms(x, from * SR, to * SR);
    expect(db(tail(wet, 0.1, 0.4) / tail(dry, 0.1, 0.4))).toBeGreaterThan(40);
    expect(db(tail(wet, 0.5, 0.6) / tail(wet, 0.05, 0.15))).toBeLessThan(-12);
    expect(allFinite(wet)).toBe(true);
    expect(wet.length).toBe(click.length + Math.round(0.6 * SR));
  });
});
