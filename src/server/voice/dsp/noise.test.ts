// @vitest-environment node
import { describe, expect, it } from "vitest";
import { rms } from "./levels.js";
import { brownNoise, pinkNoise, smoothNoise, whiteNoise } from "./noise.js";
import { createRng, deriveSeed } from "./rng.js";
import { bandPower, powerDb, spectrum } from "./testing.js";
import { SAMPLE_RATE } from "./types.js";

const SR = SAMPLE_RATE;

describe("seeded noise", () => {
  it("reproducible streams, pink noise has equal power per octave, brown loses 3 dB per octave, wander stays slow", () => {
    const a = createRng(7);
    const b = createRng(7);
    const first = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(first);
    expect(first.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(createRng(8)()).not.toBe(first[0]);
    expect(deriveSeed(1, 0)).not.toBe(deriveSeed(1, 1));
    expect(deriveSeed(1, 2)).toBe(deriveSeed(1, 2));
    const mean = Array.from({ length: 20_000 }, () => a()).reduce((s, v) => s + v, 0) / 20_000;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.01);
    expect(whiteNoise(1000, createRng(1)).every((v) => v >= -1 && v < 1)).toBe(true);

    const octave = (x: Float32Array, lo: number) => bandPower(spectrum(x, SR, 16384), lo, 2 * lo);
    const pink = pinkNoise(SR * 20, createRng(2));
    expect(rms(pink)).toBeCloseTo(1, 3);
    expect(Math.abs(powerDb(octave(pink, 250) / octave(pink, 1000)))).toBeLessThan(1);
    expect(Math.abs(powerDb(octave(pink, 1000) / octave(pink, 4000)))).toBeLessThan(1);
    const brown = brownNoise(SR * 20, createRng(3));
    expect(Math.abs(powerDb(octave(brown, 250) / octave(brown, 1000)) - 6)).toBeLessThan(1);

    const wander = smoothNoise(100 * 600, createRng(4), 1, 100);
    expect(wander.every((v) => Math.abs(v) <= 1)).toBe(true);
    const s = spectrum(wander, 100, 1024);
    expect(bandPower(s, 0, 3) / bandPower(s, 0, 50)).toBeGreaterThan(0.95);
  });
});
