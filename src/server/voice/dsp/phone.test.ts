// @vitest-environment node
import { describe, expect, it } from "vitest";
import { applyPhoneLine } from "./phone.js";
import { peak, rms } from "./levels.js";
import { whiteNoise } from "./noise.js";
import { createRng } from "./rng.js";
import { allFinite, bandPower, powerDb, sameBytes, sine, spectrum } from "./testing.js";
import { SAMPLE_RATE, type PhoneLineSpec } from "./types.js";

const SR = SAMPLE_RATE;
const db = (ratio: number) => 20 * Math.log10(ratio);

const clean: PhoneLineSpec = {
  bandHz: [300, 3400], compression: 0.4, saturation: 0, dropoutsPerMinute: 0, dropoutMs: [100, 300],
  stutter: false, hiss: 0, codecRate: null
};
const hostile: PhoneLineSpec = {
  bandHz: [400, 2800], compression: 1, saturation: 1, dropoutsPerMinute: 20, dropoutMs: [60, 250],
  stutter: true, hiss: 0.01, codecRate: 8000
};

const noise = (seconds: number, seed: number) =>
  whiteNoise(Math.round(seconds * SR), createRng(seed)).map((v) => v * 0.3);

/** Lengths in ms of the runs of 2 ms windows in which the signal is exactly silent. */
const silentRuns = (y: Float32Array): number[] => {
  const win = Math.round(0.002 * SR);
  const runs: number[] = [];
  let run = 0;
  for (let w = 0; w + win <= y.length; w += win) {
    let silent = true;
    for (let i = w; i < w + win; i++) {
      if (Math.abs(y[i]) > 1e-6) {
        silent = false;
        break;
      }
    }
    if (silent) run++;
    else if (run > 0) {
      runs.push(run * 2);
      run = 0;
    }
  }
  return runs;
};

describe("applyPhoneLine", () => {
  it("band-limits white noise like a telephone: 30 dB down above 4.5 kHz and 20 dB down below 150 Hz", () => {
    for (const spec of [clean, { ...clean, saturation: 1, compression: 1, codecRate: 8000 }, { ...hostile, dropoutsPerMinute: 0 }]) {
      const s = spectrum(applyPhoneLine(noise(8, 1), spec, 3), SR);
      const passband = bandPower(s, 500, 3000);
      expect(powerDb(bandPower(s, 4500, 12_000) / passband)).toBeLessThan(-30);
      expect(powerDb(bandPower(s, 0, 150) / passband)).toBeLessThan(-20);
    }
    const presence = spectrum(applyPhoneLine(noise(8, 2), clean, 3), SR);
    const lift = powerDb(bandPower(presence, 1200, 1600) / bandPower(presence, 600, 1000));
    expect(lift).toBeGreaterThan(0.5);
    expect(lift).toBeLessThan(4);
  });

  it("keeps the loudness of the input within 2 dB, however hard it compresses", () => {
    const voiceLike = Float32Array.from(noise(6, 4), (v, i) => v * (0.2 + 0.8 * Math.pow(Math.sin(i / 3000), 2)));
    for (const compression of [0, 0.5, 1]) {
      for (const saturation of [0, 0.5, 1]) {
        const y = applyPhoneLine(voiceLike, { ...clean, compression, saturation }, 5);
        expect(y).toHaveLength(voiceLike.length);
        expect(Math.abs(db(rms(y) / rms(voiceLike)))).toBeLessThan(2);
      }
    }
    const quiet = voiceLike.map((v) => v * 0.01);
    expect(Math.abs(db(rms(applyPhoneLine(quiet, { ...clean, compression: 1, saturation: 1 }, 5)) / rms(quiet)))).toBeLessThan(2);
  });

  it("drops out as a seeded Poisson process: right count, right lengths, hiss notwithstanding", () => {
    const tone = sine(1000, 60, SR, 0.3);
    const spec = { ...clean, dropoutsPerMinute: 30, dropoutMs: [100, 300] as [number, number] };
    const y = applyPhoneLine(tone, spec, 11);
    const runs = silentRuns(y);
    expect(runs.length).toBeGreaterThanOrEqual(15);
    expect(runs.length).toBeLessThanOrEqual(50);
    for (const ms of runs) {
      expect(ms).toBeGreaterThanOrEqual(100 - 12);
      expect(ms).toBeLessThanOrEqual(300 + 4);
    }
    expect(silentRuns(applyPhoneLine(tone, { ...spec, dropoutsPerMinute: 0 }, 11))).toHaveLength(0);

    const noisy = applyPhoneLine(tone.subarray(0, 20 * SR), { ...spec, hiss: 0.005 }, 11);
    expect(silentRuns(noisy)).toHaveLength(0);
    expect(silentRuns(applyPhoneLine(tone.subarray(0, 20 * SR), spec, 11)).length).toBeGreaterThan(0);
  });

  it("stutter repeats the audio just before a gap at a decaying level instead of going straight to silence", () => {
    const tone = sine(1000, 60, SR, 0.3);
    const base = { ...clean, dropoutsPerMinute: 30, dropoutMs: [200, 400] as [number, number] };
    const plain = silentRuns(applyPhoneLine(tone, base, 11));
    const stuttered = silentRuns(applyPhoneLine(tone, { ...base, stutter: true }, 11));
    const total = (runs: number[]) => runs.reduce((sum, ms) => sum + ms, 0);
    expect(plain.length).toBeGreaterThan(10);
    expect(stuttered.length).toBe(plain.length);
    expect(total(plain) - total(stuttered)).toBeGreaterThan(plain.length * 30);
    expect(total(plain) - total(stuttered)).toBeLessThan(plain.length * 100);
  });

  it("adds hiss at the requested RMS, low-passed, and stays silent without it", () => {
    const silence = new Float32Array(4 * SR);
    const hissy = applyPhoneLine(silence, { ...clean, hiss: 0.02 }, 3);
    expect(Math.abs(db(rms(hissy) / 0.02))).toBeLessThan(1.5);
    const s = spectrum(hissy, SR);
    expect(powerDb(bandPower(s, 4500, 12_000) / bandPower(s, 300, 3400))).toBeLessThan(-20);
    expect(applyPhoneLine(silence, clean, 3).every((v) => v === 0)).toBe(true);
  });

  it("is deterministic per seed, never mutates or lengthens its input and tolerates junk", () => {
    const x = noise(8, 6);
    const copy = Float32Array.from(x);
    const a = applyPhoneLine(x, hostile, 21);
    expect(sameBytes(a, applyPhoneLine(x, hostile, 21))).toBe(true);
    expect(sameBytes(a, applyPhoneLine(x, hostile, 22))).toBe(false);
    expect(sameBytes(x, copy)).toBe(true);
    expect(a).toHaveLength(x.length);
    expect(allFinite(a)).toBe(true);
    expect(peak(a)).toBeLessThanOrEqual(1);

    expect(applyPhoneLine(new Float32Array(0), hostile, 1)).toHaveLength(0);
    expect(applyPhoneLine(new Float32Array(1), hostile, 1)).toHaveLength(1);
    const junk = Float32Array.from([0.1, Number.NaN, Number.POSITIVE_INFINITY, -0.2, 0.3]);
    expect(allFinite(applyPhoneLine(junk, hostile, 1))).toBe(true);
    expect(allFinite(applyPhoneLine(noise(1, 7), { ...hostile, dropoutMs: [5, 2], bandHz: [3000, 200] }, 1))).toBe(true);
  });
});
