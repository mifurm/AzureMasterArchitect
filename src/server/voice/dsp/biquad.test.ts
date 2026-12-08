// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Biquad, Svf, bandpass, butterworth, cascade, highpass, lowpass } from "./biquad.js";
import { rms } from "./levels.js";
import { createRng } from "./rng.js";
import { allFinite, sine } from "./testing.js";
import { SAMPLE_RATE } from "./types.js";

const SR = SAMPLE_RATE;
const db = (ratio: number) => 20 * Math.log10(ratio);
const gainAt = (filter: (x: Float32Array) => Float32Array, hz: number): number => {
  const tone = sine(hz, 0.5, SR, 0.5);
  return db(rms(filter(tone), SR * 0.2, SR * 0.5) / rms(tone, SR * 0.2, SR * 0.5));
};

describe("biquad filters", () => {
  it("RBJ low-pass, high-pass and band-pass have their textbook shapes; Butterworth cascades steepen the slope", () => {
    expect(Math.abs(gainAt((x) => lowpass(x, 1000), 250))).toBeLessThan(0.3);
    expect(gainAt((x) => lowpass(x, 1000), 4000)).toBeLessThan(-20);
    expect(Math.abs(gainAt((x) => highpass(x, 1000), 4000))).toBeLessThan(0.3);
    expect(gainAt((x) => highpass(x, 1000), 250)).toBeLessThan(-20);
    expect(Math.abs(gainAt((x) => bandpass(x, 1000, 2), 1000))).toBeLessThan(0.1);
    expect(gainAt((x) => bandpass(x, 1000, 2), 125)).toBeLessThan(-15);
    expect(gainAt((x) => Biquad.peaking(1400, 1, 3).run(x), 1400)).toBeCloseTo(3, 1);

    const fourth = (x: Float32Array) => cascade(butterworth("lowpass", 1000, 4), x);
    expect(gainAt(fourth, 1000)).toBeCloseTo(-3, 0);
    expect(gainAt(fourth, 2000)).toBeLessThan(-22);
    expect(() => Biquad.lowpass(-1)).toThrow(RangeError);
    expect(lowpass(new Float32Array(0), 500)).toHaveLength(0);
    expect(allFinite(lowpass(Float32Array.from([1, Number.NaN, 2]), 500))).toBe(true);
  });

  it("the state-variable filter stays bounded while its cutoff sweeps four octaves", () => {
    const rng = createRng(1);
    const sweeper = new Svf(SR);
    let largest = 0;
    for (let i = 0; i < SR; i++) {
      if (i % 16 === 0) sweeper.tune(100 * Math.pow(60, i / SR), 8);
      sweeper.tick(rng() * 2 - 1);
      largest = Math.max(largest, Math.abs(sweeper.lp), Math.abs(sweeper.bp), Math.abs(sweeper.hp));
    }
    expect(largest).toBeLessThan(40);
    expect(Number.isFinite(largest)).toBe(true);
  });
});
