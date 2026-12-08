// @vitest-environment node
import { describe, expect, it } from "vitest";
import { DISTANCE_PRESETS, renderEvent } from "./events.js";
import { peak, rms } from "./levels.js";
import { allFinite, bandPower, envelope, peakHz, powerDb, sameBytes, spectrum } from "./testing.js";
import { SAMPLE_RATE, type EventKind, type EventSpec } from "./types.js";

const SR = SAMPLE_RATE;
const db = (ratio: number) => 20 * Math.log10(ratio);
const ALL_KINDS: EventKind[] = ["passby", "horn", "siren", "crash", "thud", "glass", "breath", "gasp", "bell", "alarm"];

const render = (spec: Partial<EventSpec> & Pick<EventSpec, "kind">, seed = 3) =>
  renderEvent({ atSec: 0, level: 0.8, distance: 0, ...spec }, seed);

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Dominant frequency of 4096-sample windows (hop 2048) that are loud enough to measure. */
const dominantTrack = (x: Float32Array, loHz: number, hiHz: number): { t: number; hz: number }[] => {
  const out: { t: number; hz: number }[] = [];
  for (let start = 0; start + 4096 <= x.length; start += 2048) {
    const segment = x.subarray(start, start + 4096);
    if (rms(segment) > 1e-3) out.push({ t: start / SR, hz: peakHz(spectrum(segment, SR, 4096), loHz, hiHz) });
  }
  return out;
};

/** Period of the loudest repetition in the 10 ms envelope, found by autocorrelation between 0.4 s and 2 s. */
const breathPeriod = (x: Float32Array): number => {
  const env = envelope(x, SR, 0.01);
  const centre = mean(Array.from(env));
  const z = Array.from(env, (v) => v - centre);
  let best = 0;
  let bestLag = 0;
  for (let lag = 40; lag <= 200; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < z.length; i++) sum += z[i] * z[i + lag];
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return bestLag * 0.01;
};

describe("sound events", () => {
  it("the siren alternates between a high and a low tone about every 0.6 s, both within 550-1000 Hz", () => {
    const track = dominantTrack(render({ kind: "siren", durationSec: 8 }).subarray(0, 8 * SR), 300, 2000);
    expect(track.every(({ hz }) => hz >= 550 && hz <= 1000)).toBe(true);
    const high = track.filter(({ hz }) => hz > 760);
    const low = track.filter(({ hz }) => hz <= 760);
    expect(high.length).toBeGreaterThan(track.length * 0.3);
    expect(low.length).toBeGreaterThan(track.length * 0.3);
    const changes = track.filter((point, i) => i > 0 && point.hz > 760 !== track[i - 1].hz > 760).length;
    expect(changes).toBeGreaterThanOrEqual(8);
    expect(changes).toBeLessThanOrEqual(20);
    const ratio = mean(high.filter(({ hz }) => hz > 820).map(({ hz }) => hz)) / mean(low.filter(({ hz }) => hz < 700).map(({ hz }) => hz));
    expect(ratio).toBeGreaterThan(1.25);
    expect(ratio).toBeLessThan(1.45);
  });

  it("an approaching siren swells and brightens, a receding one fades, darkens and sags about 4% in pitch", () => {
    const quarter = (x: Float32Array, q: number) => x.subarray(Math.round((q * 8 * SR) / 4), Math.round(((q + 1) * 8 * SR) / 4));
    const approaching = render({ kind: "siren", durationSec: 8, motion: "approaching" });
    const receding = render({ kind: "siren", durationSec: 8, motion: "receding" });
    expect(db(rms(quarter(approaching, 3)) / rms(quarter(approaching, 0)))).toBeGreaterThan(15);
    expect(db(rms(quarter(receding, 0)) / rms(quarter(receding, 3)))).toBeGreaterThan(15);
    const brightness = (x: Float32Array) => bandPower(spectrum(x, SR), 2000, 12_000) / bandPower(spectrum(x, SR), 0, 12_000);
    expect(brightness(quarter(approaching, 3))).toBeGreaterThan(brightness(quarter(approaching, 0)) * 3);
    expect(brightness(quarter(receding, 0))).toBeGreaterThan(brightness(quarter(receding, 3)) * 3);

    const highTones = (x: Float32Array, from: number, to: number) =>
      dominantTrack(x.subarray(0, 8 * SR), 300, 2000).filter(({ t, hz }) => t >= from && t < to && hz > 760).map(({ hz }) => hz);
    const drop = mean(highTones(receding, 5, 7.5)) / mean(highTones(receding, 0, 1.5));
    expect(drop).toBeGreaterThan(0.95);
    expect(drop).toBeLessThan(0.985);
  });

  it("the horn is a two-tone buzz around 420 and 500 Hz; variants give one honk, two honks or a long one", () => {
    const honk = (variant: number) => render({ kind: "horn", variant });
    const s = spectrum(honk(0), SR, 16_384);
    const top = peakHz(s, 100, 4000);
    expect(top).toBeGreaterThanOrEqual(380);
    expect(top).toBeLessThanOrEqual(560);
    const second = peakHz(s, top < 460 ? 470 : 380, top < 460 ? 560 : 450);
    expect(Math.abs(second - top)).toBeGreaterThan(50);
    expect(bandPower(s, 1500, 4500)).toBeGreaterThan(bandPower(s, 380, 560) * 0.003);

    const activeSeconds = (x: Float32Array) => envelope(x, SR, 0.01).filter((v) => v > 0.1 * peak(x) * 0.3).length * 0.01;
    expect(activeSeconds(honk(0))).toBeLessThan(0.6);
    expect(activeSeconds(honk(2))).toBeGreaterThan(0.8);
    const double = envelope(honk(1), SR, 0.01);
    const limit = 0.05 * Math.max(...double);
    const first = double.findIndex((v) => v > limit);
    const last = double.length - 1 - [...double].reverse().findIndex((v) => v > limit);
    const gap = double.slice(first, last).filter((v) => v < limit).length;
    expect(gap).toBeGreaterThanOrEqual(6);
  });

  it("a crash starts within 5 ms and decays away", () => {
    const x = render({ kind: "crash", level: 1 });
    const top = peak(x);
    const onset = x.findIndex((v) => Math.abs(v) >= 0.1 * top);
    expect(onset).toBeGreaterThanOrEqual(0);
    expect(onset / SR).toBeLessThan(0.005);
    const e = envelope(x, SR, 0.1);
    expect(e[0]).toBeGreaterThan(e[1]);
    expect(e[1]).toBeGreaterThan(e[2]);
    expect(e[2]).toBeGreaterThan(e[3]);
    expect(db(e[6] / e[0])).toBeLessThan(-40);
    const dense = render({ kind: "crash", level: 1, intensity: 1 });
    const sparse = render({ kind: "crash", level: 1, intensity: 0 });
    const metallic = (y: Float32Array) => bandPower(spectrum(y.subarray(Math.round(0.3 * SR), Math.round(0.8 * SR)), SR, 4096), 400, 2300);
    expect(metallic(dense)).toBeGreaterThan(metallic(sparse));
  });

  it("heavy breathing is faster and rougher at high intensity", () => {
    const calm = render({ kind: "breath", intensity: 0 }).subarray(0, 4 * SR);
    const heavy = render({ kind: "breath", intensity: 1 }).subarray(0, 4 * SR);
    const calmPeriod = breathPeriod(calm);
    const heavyPeriod = breathPeriod(heavy);
    expect(calmPeriod).toBeGreaterThanOrEqual(1.2);
    expect(calmPeriod).toBeLessThanOrEqual(1.6);
    expect(heavyPeriod).toBeGreaterThanOrEqual(0.45);
    expect(heavyPeriod).toBeLessThanOrEqual(0.7);

    const roughness = (x: Float32Array) => {
      const fast = envelope(x, SR, 0.004);
      const centre = mean(Array.from(fast));
      const s = spectrum(Float32Array.from(fast, (v) => v - centre), 250, 512);
      return bandPower(s, 22, 38) / bandPower(s, 0.5, 120);
    };
    expect(roughness(heavy)).toBeGreaterThan(roughness(calm) * 2);
  });

  it("every event kind is audible, finite and peaks at level times the distance gain at every distance", () => {
    for (const kind of ALL_KINDS) {
      for (const distance of [0, 1, 2] as const) {
        const x = render({ kind, distance, level: 0.8 }, 5);
        expect(allFinite(x)).toBe(true);
        expect(peak(x)).toBeCloseTo(0.8 * DISTANCE_PRESETS[distance].gain, 3);
        expect(rms(x)).toBeGreaterThan(1e-3);
      }
      expect(peak(render({ kind, level: 0 }))).toBe(0);
      expect(peak(render({ kind, level: 9 }))).toBeLessThanOrEqual(1);
    }
  });

  it("events are deterministic per seed and vary with seed and variant", () => {
    for (const kind of ALL_KINDS) {
      const a = render({ kind }, 8);
      expect(sameBytes(a, render({ kind }, 8))).toBe(true);
      expect(sameBytes(a, render({ kind }, 9))).toBe(false);
      expect(sameBytes(a, render({ kind, variant: 1 }, 8))).toBe(false);
    }
    const strikes = (variant: number) => render({ kind: "bell", variant }).length / SR;
    expect(strikes(2) - strikes(0)).toBeGreaterThan(0.4);
  });

  it("each sound has its own character: glass is bright, thuds are low, bells ring near 2 kHz, gasps are short and passbys travel", () => {
    const share = (x: Float32Array, lo: number, hi: number) => bandPower(spectrum(x, SR), lo, hi) / bandPower(spectrum(x, SR), 0, 12_000);
    expect(share(render({ kind: "glass" }), 2500, 12_000)).toBeGreaterThan(0.7);
    expect(share(render({ kind: "thud" }), 0, 500)).toBeGreaterThan(0.9);
    const bell = peakHz(spectrum(render({ kind: "bell" }), SR, 16_384), 1000, 6000);
    expect(bell).toBeGreaterThan(1900);
    expect(bell).toBeLessThan(2150);

    const gasp = render({ kind: "gasp" });
    expect(envelope(gasp, SR, 0.01).filter((v) => v > 0.05 * peak(gasp)).length * 0.01).toBeLessThan(0.35);
    const voiced = (intensity: number) => bandPower(spectrum(render({ kind: "gasp", intensity }), SR, 4096), 240, 420);
    expect(powerDb(voiced(1) / voiced(0))).toBeGreaterThan(6);

    const swellAt = (motion: EventSpec["motion"]) => {
      const e = envelope(render({ kind: "passby", motion, durationSec: 3 }).subarray(0, 3 * SR), SR, 0.05);
      return e.indexOf(Math.max(...e)) / e.length;
    };
    expect(Math.abs(swellAt("steady") - 0.5)).toBeLessThan(0.12);
    expect(swellAt("approaching")).toBeGreaterThan(0.58);
    expect(swellAt("receding")).toBeLessThan(0.42);

    const alarm = dominantTrack(render({ kind: "alarm", durationSec: 3 }).subarray(0, 3 * SR), 500, 1600);
    expect(alarm.some(({ hz }) => Math.abs(hz - 800) < 60)).toBe(true);
    expect(alarm.some(({ hz }) => Math.abs(hz - 1200) < 60)).toBe(true);
  });
});
