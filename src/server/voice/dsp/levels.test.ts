// @vitest-environment node
import { describe, expect, it } from "vitest";
import { distort, duck, fade, limit, mixInto, normalizeRms, peak, resample, resampleTo, rms, trimSilence } from "./levels.js";
import { createRng } from "./rng.js";
import { whiteNoise } from "./noise.js";
import { bandPower, peakHz, powerDb, sine, spectrum } from "./testing.js";
import { SAMPLE_RATE } from "./types.js";

const SR = SAMPLE_RATE;
const db = (ratio: number) => 20 * Math.log10(ratio);

describe("level utilities", () => {
  it("measures rms and peak, and normalizeRms hits its target without touching the input or inventing signal", () => {
    expect(rms(sine(440, 1, SR, 0.5))).toBeCloseTo(0.5 / Math.SQRT2, 3);
    expect(peak(sine(440, 1, SR, 0.5))).toBeCloseTo(0.5, 3);
    expect(rms(new Float32Array(0))).toBe(0);
    expect(peak(new Float32Array(0))).toBe(0);

    const noise = whiteNoise(SR, createRng(1));
    const before = rms(noise);
    const scaled = normalizeRms(noise, 0.05);
    expect(Math.abs(db(rms(scaled) / 0.05))).toBeLessThan(0.1);
    expect(rms(noise)).toBe(before);
    expect(peak(normalizeRms(new Float32Array(100), 0.1))).toBe(0);
    expect(normalizeRms(new Float32Array(0), 0.1)).toHaveLength(0);
  });

  it("trimSilence keeps the speech with about keepMs around it, and returns nothing for silence", () => {
    const quiet = (seconds: number, seed: number) => whiteNoise(Math.round(seconds * SR), createRng(seed)).map((v) => v * 1e-3);
    const speech = sine(300, 1, SR, 0.3);
    const x = Float32Array.from([...quiet(0.5, 1), ...speech, ...quiet(0.5, 2)]);
    const trimmed = trimSilence(x);
    expect(Math.abs(trimmed.length / SR - 1.08)).toBeLessThan(0.012);
    expect(peak(trimmed)).toBeCloseTo(0.3, 2);
    expect(trimSilence(quiet(1, 3))).toHaveLength(0);
    expect(trimSilence(x, -45, 0).length / SR).toBeLessThan(1.02);
    expect(trimSilence(new Float32Array(0))).toHaveLength(0);
  });

  it("fade ramps the ends smoothly and leaves the middle alone", () => {
    const ones = new Float32Array(SR).fill(1);
    const faded = fade(ones, 100, 200);
    expect(faded[0]).toBe(0);
    expect(faded[faded.length - 1]).toBe(0);
    expect(faded[Math.round(0.05 * SR)]).toBeCloseTo(0.5, 2);
    expect(faded[Math.round(0.5 * SR)]).toBe(1);
    expect(ones[0]).toBe(1);
    expect(fade(new Float32Array(10).fill(1), 1000, 1000)).toHaveLength(10);
    expect(fade(new Float32Array(0), 10, 10)).toHaveLength(0);
  });

  it("resample is varispeed: ratio 2 halves the duration and doubles the pitch", () => {
    const tone = sine(1000, 1, SR, 0.5);
    const fast = resample(tone, 2);
    expect(Math.abs(fast.length - SR / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(peakHz(spectrum(fast, SR), 100, 8000) - 2000)).toBeLessThan(6);
    expect(Math.abs(db(rms(fast) / rms(tone)))).toBeLessThan(0.3);
    const slow = resample(tone, 0.5);
    expect(Math.abs(slow.length - 2 * SR)).toBeLessThanOrEqual(2);
    expect(Math.abs(peakHz(spectrum(slow, SR), 100, 8000) - 500)).toBeLessThan(6);
    expect(Array.from(resample(tone, 1))).toEqual(Array.from(tone));
    expect(() => resample(tone, 0)).toThrow(RangeError);
    expect(resample(new Float32Array(0), 2)).toHaveLength(0);
  });

  it("resampleTo is band-limited and keeps a 1 kHz tone within 1 dB over a 48 -> 24 -> 48 kHz trip", () => {
    const tone = sine(1000, 1, 48_000, 0.5);
    const down = resampleTo(tone, 48_000, 24_000);
    const back = resampleTo(down, 24_000, 48_000);
    expect(down).toHaveLength(24_000);
    expect(back).toHaveLength(48_000);
    const middle = (x: Float32Array) => rms(x, Math.round(x.length * 0.2), Math.round(x.length * 0.8));
    expect(Math.abs(db(middle(back) / middle(tone)))).toBeLessThan(1);

    const aliasing = resampleTo(sine(15_000, 1, 48_000, 0.5), 48_000, 24_000);
    expect(db(middle(aliasing) / 0.35)).toBeLessThan(-40);

    const up = resampleTo(sine(1000, 1, 16_000, 0.5), 16_000, 24_000);
    expect(up).toHaveLength(24_000);
    expect(Math.abs(db(middle(up) / middle(sine(1000, 1, 24_000, 0.5))))).toBeLessThan(0.3);
  });

  it("distort is the identity at 0 and an odd, full-scale-preserving soft clip above it", () => {
    const tone = sine(500, 1, SR, 0.5);
    expect(Array.from(distort(tone, 0))).toEqual(Array.from(tone));
    const clipped = distort(tone, 0.5);
    const s = spectrum(clipped, SR);
    expect(powerDb(bandPower(s, 1400, 1600) / bandPower(s, 400, 600))).toBeGreaterThan(-35);
    expect(powerDb(bandPower(s, 900, 1100) / bandPower(s, 400, 600))).toBeLessThan(-60);
    expect(distort(Float32Array.from([1, -1, 0]), 0.7)[0]).toBeCloseTo(1, 5);
    expect(distort(Float32Array.from([1, -1, 0]), 0.7)[1]).toBeCloseTo(-1, 5);
    expect(peak(distort(sine(100, 0.1, SR, 3), 1))).toBeLessThanOrEqual(1);
  });

  it("limit never exceeds the ceiling, leaves quiet audio untouched and recovers after a peak", () => {
    const loud = whiteNoise(SR * 2, createRng(5)).map((v, i) => v * (i % 9000 < 200 ? 4 : 0.6));
    for (const ceiling of [0.89, 0.5, 0.123456789]) expect(peak(limit(loud, ceiling))).toBeLessThanOrEqual(ceiling);

    const quiet = sine(300, 1, SR, 0.5);
    expect(Array.from(limit(quiet))).toEqual(Array.from(quiet));

    const withSpike = sine(300, 2, SR, 0.3);
    withSpike[SR] = 4;
    const limited = limit(withSpike);
    expect(Math.abs(limited[SR])).toBeLessThanOrEqual(0.89);
    const later = SR + Math.round(0.8 * SR);
    expect(Math.abs(limited[later] - withSpike[later])).toBeLessThan(0.005);
    expect(limit(new Float32Array(0))).toHaveLength(0);
    expect(() => limit(quiet, 0)).toThrow(RangeError);
  });

  it("duck lowers the level inside the windows by about gainDb, easing in before and out after", () => {
    const x = whiteNoise(4 * SR, createRng(9)).map((v) => v * 0.3);
    const windows = [{ fromSec: 1, toSec: 2 }];
    const ducked = duck(x, windows, -12, 50, 200);
    expect(Math.abs(db(rms(ducked, 1.1 * SR, 1.9 * SR) / rms(x, 1.1 * SR, 1.9 * SR)) + 12)).toBeLessThan(0.5);
    const easing = db(rms(ducked, 0.96 * SR, 0.99 * SR) / rms(x, 0.96 * SR, 0.99 * SR));
    expect(easing).toBeLessThan(-2);
    expect(easing).toBeGreaterThan(-12);
    expect(Array.from(ducked.subarray(0, Math.round(0.9 * SR)))).toEqual(Array.from(x.subarray(0, Math.round(0.9 * SR))));
    expect(Array.from(ducked.subarray(Math.round(2.3 * SR)))).toEqual(Array.from(x.subarray(Math.round(2.3 * SR))));
    expect(Array.from(duck(x, [], -12, 50, 200))).toEqual(Array.from(x));
  });

  it("mixInto adds with gain and survives any overrun", () => {
    const dest = new Float32Array(10);
    mixInto(dest, Float32Array.from([1, 1, 1]), 8, 0.5);
    expect(Array.from(dest.subarray(7))).toEqual([0, 0.5, 0.5]);
    mixInto(dest, Float32Array.from([2, 3, 4]), -2);
    expect(dest[0]).toBe(4);
    mixInto(dest, Float32Array.from([9]), 10);
    mixInto(dest, Float32Array.from([9]), 1e9);
    mixInto(dest, Float32Array.from([9]), Number.NaN);
    mixInto(dest, Float32Array.from([9]), 1, Number.NaN);
    mixInto(dest, new Float32Array(100).fill(1), -50);
    mixInto(new Float32Array(0), Float32Array.from([1]), 0);
    expect(dest.every((v) => Number.isFinite(v))).toBe(true);
    expect(dest[1]).toBe(1);
  });
});
