// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderAmbience } from "./ambience.js";
import { applyPhoneLine } from "./phone.js";
import { peak, rms } from "./levels.js";
import { allFinite, bandPower, envelope, peakHz, percentile, powerDb, sameBytes, spectrum } from "./testing.js";
import { SAMPLE_RATE, type AmbienceSpec, type BedKind, type BedSpec, type EventKind, type EventSpec } from "./types.js";

const SR = SAMPLE_RATE;
const db = (ratio: number) => 20 * Math.log10(ratio);

const bed = (kind: BedKind, seconds: number, extra: Partial<BedSpec> = {}) =>
  renderAmbience({
    durationSec: seconds, seed: 7, events: [],
    beds: [{ kind, rms: 0.04, fromSec: 0, toSec: seconds, fadeSec: 0, ...extra }]
  });

const share = (x: Float32Array, loHz: number, hiHz: number, size = 8192) => {
  const s = spectrum(x, SR, size);
  return bandPower(s, loHz, hiHz) / bandPower(s, 0, SR / 2);
};
const swing = (x: Float32Array) => {
  const e = envelope(x, SR, 0.1);
  return db(percentile(e, 95) / percentile(e, 5));
};

describe("renderAmbience", () => {
  it("is deterministic per seed and sized to ceil(duration x rate)", () => {
    const spec: AmbienceSpec = {
      durationSec: 6.0001, seed: 11,
      beds: [{ kind: "traffic", rms: 0.03, fromSec: 0, toSec: 6 }, { kind: "crowd", rms: 0.02, fromSec: 1, toSec: 5 }],
      events: [{ kind: "horn", atSec: 2, level: 0.5 }, { kind: "siren", atSec: 3, level: 0.4, motion: "approaching" }]
    };
    const a = renderAmbience(spec);
    expect(a).toHaveLength(Math.ceil(6.0001 * SR));
    expect(sameBytes(a, renderAmbience(spec))).toBe(true);
    expect(sameBytes(a, renderAmbience({ ...spec, seed: 12 }))).toBe(false);
    expect(allFinite(a)).toBe(true);
    expect(peak(a)).toBeGreaterThan(0.05);

    const narrow = renderAmbience({ ...spec, sampleRate: 16_000 });
    expect(narrow).toHaveLength(Math.ceil(6.0001 * 16_000));
    expect(allFinite(narrow)).toBe(true);
    expect(rms(narrow)).toBeGreaterThan(0.01);
    expect(renderAmbience({ ...spec, durationSec: 0 })).toHaveLength(0);
    expect(renderAmbience({ ...spec, durationSec: -3 })).toHaveLength(0);
    expect(() => renderAmbience({ ...spec, durationSec: Number.NaN })).toThrow(RangeError);
  });

  it("beds fade in and out, land on their RMS over the span and are silent outside it", () => {
    const spec: AmbienceSpec = {
      durationSec: 20, seed: 3, events: [],
      beds: [{ kind: "traffic", rms: 0.05, fromSec: 5, toSec: 15, fadeSec: 2 }]
    };
    const x = renderAmbience(spec);
    expect(peak(x.subarray(0, 5 * SR - 1))).toBe(0);
    expect(peak(x.subarray(15 * SR + 1))).toBe(0);
    expect(Math.abs(db(rms(x, 5 * SR, 15 * SR) / 0.05))).toBeLessThan(0.05);
    expect(rms(x, 5 * SR, 5.3 * SR)).toBeLessThan(rms(x, 9 * SR, 9.3 * SR) * 0.5);
    expect(rms(x, 14.7 * SR, 15 * SR)).toBeLessThan(rms(x, 9 * SR, 9.3 * SR) * 0.5);

    const kinds: BedKind[] = ["traffic", "wind", "crowd", "engine", "hum", "hazard", "room"];
    for (const kind of kinds) {
      const y = bed(kind, 10, { rms: 0.01, fadeSec: 1.5 });
      expect(allFinite(y)).toBe(true);
      expect(Math.abs(db(rms(y) / 0.01))).toBeLessThan(0.1);
      expect(peak(y)).toBeLessThan(1);
    }
  });

  it("traffic is a low rumble with swells that deepen with intensity", () => {
    const x = bed("traffic", 30);
    expect(share(x, 0, 1000)).toBeGreaterThan(0.8);
    expect(Math.abs(db(rms(x) / 0.04))).toBeLessThan(1);
    expect(swing(bed("traffic", 60, { intensity: 1 }))).toBeGreaterThan(swing(bed("traffic", 60, { intensity: 0 })) + 2);
  });

  it("wind is low and gusty: gusts leave the level swinging by more than 6 dB", () => {
    const x = bed("wind", 60);
    expect(share(x, 0, 1000)).toBeGreaterThan(0.8);
    expect(swing(x)).toBeGreaterThanOrEqual(6);
    expect(bandPower(spectrum(x, SR), 80, 800) / bandPower(spectrum(x, SR), 0, SR / 2)).toBeGreaterThan(0.9);
  });

  it("crowd is babble: syllable-rate modulation, speech band, no single pitch", () => {
    const x = bed("crowd", 30);
    expect(share(x, 150, 4000)).toBeGreaterThan(0.9);
    const e = Array.from(envelope(x, SR, 0.01));
    const centre = e.reduce((s, v) => s + v, 0) / e.length;
    const modulation = spectrum(Float32Array.from(e, (v) => v - centre), 100, 1024);
    expect(bandPower(modulation, 2, 9) / bandPower(modulation, 0.3, 40)).toBeGreaterThan(0.5);
    const fine = spectrum(x, SR, 16_384);
    const speechBand = Array.from(fine.power.slice(Math.round(100 / fine.binHz), Math.round(400 / fine.binHz))).sort((a, b) => a - b);
    expect(powerDb(speechBand[speechBand.length - 1] / speechBand[Math.floor(speechBand.length / 2)])).toBeLessThan(25);
  });

  it("an idling engine is strongest below 80 Hz, mains hum sits at 50, 100 and 150 Hz", () => {
    const engine = spectrum(bed("engine", 20), SR, 16_384);
    const idle = peakHz(engine, 5, 400);
    expect(idle).toBeGreaterThan(24);
    expect(idle).toBeLessThan(32);
    expect(bandPower(engine, 5, 80)).toBeGreaterThan(bandPower(engine, 80, 4000));

    const hum = spectrum(bed("hum", 20), SR, 16_384);
    for (const hz of [50, 100, 150]) expect(Math.abs(peakHz(hum, hz - 10, hz + 10) - hz)).toBeLessThan(1.5);
    const tones = [50, 100, 150].map((hz) => bandPower(hum, hz - 2, hz + 2));
    expect(tones[0]).toBeGreaterThan(tones[1]);
    expect(tones[1]).toBeGreaterThan(tones[2]);
    expect(powerDb(tones[2] / bandPower(hum, 200, 1000))).toBeGreaterThan(40);
  });

  it("the hazard relay ticks about 1.5 times a second around 2 kHz", () => {
    const seconds = 20;
    const x = bed("hazard", seconds, { rms: 0.01 });
    const e = envelope(x, SR, 0.001);
    const threshold = 0.3 * e.reduce((m, v) => Math.max(m, v), 0);
    let clicks = 0;
    let last = -1000;
    for (let i = 1; i < e.length; i++) {
      if (e[i] >= threshold && e[i - 1] < threshold && i - last > 200) {
        clicks++;
        last = i;
      }
    }
    expect(clicks / seconds).toBeGreaterThan(1.35);
    expect(clicks / seconds).toBeLessThan(1.65);
    const hz = peakHz(spectrum(x, SR), 1000, 3500);
    expect(hz).toBeGreaterThan(1500);
    expect(hz).toBeLessThan(2500);
  });

  it("stays inside full scale when loud layers pile up, and shrugs off events and beds outside the call", () => {
    const events: EventSpec[] = (["horn", "crash", "siren", "alarm", "glass", "bell"] as EventKind[])
      .map((kind) => ({ kind, atSec: 1, level: 1, distance: 0 }));
    const loud = renderAmbience({
      durationSec: 5, seed: 1, events,
      beds: [{ kind: "traffic", rms: 0.3, fromSec: 0, toSec: 5 }, { kind: "wind", rms: 0.3, fromSec: 0, toSec: 5 }]
    });
    expect(peak(loud)).toBeLessThanOrEqual(1);
    expect(allFinite(loud)).toBe(true);

    const odd = renderAmbience({
      durationSec: 3, seed: 2,
      beds: [
        { kind: "room", rms: 0.02, fromSec: -5, toSec: 1 },
        { kind: "hum", rms: 0.02, fromSec: 2, toSec: Number.POSITIVE_INFINITY },
        { kind: "wind", rms: 0.02, fromSec: 10, toSec: 20 },
        { kind: "engine", rms: 0, fromSec: 0, toSec: 3 },
        { kind: "traffic", rms: 0.02, fromSec: Number.NaN, toSec: 3 }
      ],
      events: [
        { kind: "crash", atSec: -0.2, level: 0.5 },
        { kind: "horn", atSec: 99, level: 0.5 },
        { kind: "thud", atSec: Number.NaN, level: 0.5 },
        { kind: "bell", atSec: 2.9, level: 0.5, distance: 2 }
      ]
    });
    expect(odd).toHaveLength(3 * SR);
    expect(allFinite(odd)).toBe(true);
    expect(rms(odd, 0, 0.5 * SR)).toBeGreaterThan(0.001);
    expect(peak(renderAmbience({ durationSec: 2, seed: 1, beds: [], events: [] }))).toBe(0);
  });

  it("renders 90 s with 6 beds and 20 events plus a phone line in a few seconds", () => {
    const kinds: EventKind[] = ["horn", "siren", "crash", "passby", "thud", "glass", "breath", "gasp", "bell", "alarm"];
    const spec: AmbienceSpec = {
      durationSec: 90, seed: 42,
      beds: (["traffic", "wind", "crowd", "engine", "hazard", "room"] as BedKind[]).map((kind) => ({
        kind, rms: 0.02, fromSec: 0, toSec: 90
      })),
      events: Array.from({ length: 20 }, (_, i) => ({
        kind: kinds[i % 10], atSec: 3 + i * 4, level: 0.5, distance: (i % 3) as 0 | 1 | 2
      }))
    };
    const started = performance.now();
    const ambience = renderAmbience(spec);
    const line = applyPhoneLine(ambience, {
      bandHz: [300, 3400], compression: 0.6, saturation: 0.4, dropoutsPerMinute: 8, dropoutMs: [80, 300],
      stutter: true, hiss: 0.004, codecRate: 8000
    }, 9);
    const elapsed = performance.now() - started;
    expect(ambience).toHaveLength(90 * SR);
    expect(line).toHaveLength(90 * SR);
    expect(allFinite(line)).toBe(true);
    expect(peak(ambience)).toBeLessThanOrEqual(1);
    expect(elapsed).toBeLessThan(6000);
  });
});
