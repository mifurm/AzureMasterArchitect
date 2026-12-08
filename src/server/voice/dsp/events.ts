import { Biquad, Svf, butterworth, cascade } from "./biquad.js";
import { applyDistance } from "./distance.js";
import { clamp, fade, finiteOr, normalizeRms, peak, requireFinite } from "./levels.js";
import { smoothNoise, whiteNoise } from "./noise.js";
import { createRng, deriveSeed, logUniform, randInt, uniform, type Rng } from "./rng.js";
import { SAMPLE_RATE, type DistanceSpec, type EventSpec, type Pcm } from "./types.js";

const TAU = 2 * Math.PI;
const LN_1000 = Math.log(1000);

/** Near, mid and far: progressively darker, quieter and wetter. */
export const DISTANCE_PRESETS: readonly DistanceSpec[] = [
  { lowpassHz: 6000, gain: 1, reverb: 0.12 },
  { lowpassHz: 2500, gain: 0.62, reverb: 0.3 },
  { lowpassHz: 1200, gain: 0.35, reverb: 0.55 }
];

interface Voice {
  rng: Rng;
  sr: number;
  intensity: number;
  variant: number;
  motion: "approaching" | "receding" | "steady";
  durationSec?: number;
}

/** Amplitude factor of an exponential decay that has fallen 60 dB after t60 seconds. */
const decay = (t: number, t60: number): number => Math.exp((-LN_1000 * t) / t60);
const smoothstep = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};
/** Eases a sound in over inSec and out over outSec so an event never starts or stops with a step. */
const edges = (t: number, duration: number, inSec: number, outSec: number): number =>
  smoothstep(t / inSec) * smoothstep((duration - t) / outSec);
const cycle = (variant: number, count: number): number =>
  Number.isFinite(variant) ? ((Math.trunc(variant) % count) + count) % count : 0;

const harmonicSeries = (count: number, slope: number, oddOnly = false): number[] =>
  Array.from({ length: Math.max(1, count) }, (_, k) => (oddOnly && k % 2 === 1 ? 0 : Math.pow(k + 1, -slope)));

/** Sum of harmonics of one phase, via the sine recurrence. */
function additive(theta: number, amps: readonly number[]): number {
  const twoCos = 2 * Math.cos(theta);
  let previous = 0;
  let current = Math.sin(theta);
  let sum = 0;
  for (let k = 0; k < amps.length; k++) {
    sum += amps[k] * current;
    const next = twoCos * current - previous;
    previous = current;
    current = next;
  }
  return sum;
}

const band = (x: Pcm, lowHz: number, highHz: number, sr: number): Pcm =>
  cascade([...butterworth("highpass", lowHz, 4, sr), ...butterworth("lowpass", highHz, 4, sr)], x);

function passby({ rng, sr, intensity, motion, durationSec }: Voice): Pcm {
  const duration = clamp(finiteOr(durationSec, 2.5), 1.5, 3.5);
  const n = Math.round(duration * sr);
  const peakAt = duration * (motion === "approaching" ? 0.66 : motion === "receding" ? 0.34 : 0.5);
  const sigmaBefore = peakAt / 2.6;
  const sigmaAfter = (duration - peakAt) / 2.6;
  const brightHz = 1000 + 800 * intensity;
  const filter = new Svf(sr);
  const smoother = new Svf(sr);
  const rumble = new Svf(sr);
  rumble.tune(120, 0.7);
  const noise = whiteNoise(n, rng);
  const lowNoise = whiteNoise(n, rng);
  const swish = new Float32Array(n);
  const body = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const z = (t - peakAt) / (t < peakAt ? sigmaBefore : sigmaAfter);
    const bell = Math.exp(-0.5 * z * z);
    if ((i & 15) === 0) {
      const base = t < peakAt ? 250 : 300;
      const centre = base + (brightHz - base) * bell;
      filter.tune(centre, 1.2);
      smoother.tune(centre * 2.2, 0.7);
    }
    filter.tick(noise[i]);
    smoother.tick(filter.bp);
    rumble.tick(lowNoise[i]);
    swish[i] = smoother.lp * bell;
    body[i] = rumble.lp * Math.exp(-0.5 * (z / 1.5) * (z / 1.5));
  }
  const mix = normalizeRms(swish, 1);
  const lowEnd = normalizeRms(body, 0.55);
  for (let i = 0; i < n; i++) mix[i] += lowEnd[i];
  return mix;
}

function horn({ rng, sr, variant, durationSec }: Voice): Pcm {
  const kind = cycle(variant, 3);
  const doubleSec = finiteOr(durationSec, 0.76);
  const honk = kind === 1 ? doubleSec * 0.42 : finiteOr(durationSec, kind === 2 ? 0.9 : 0.45);
  const gap = kind === 1 ? doubleSec * 0.16 : 0;
  const spans: [number, number][] = kind === 1 ? [[0, honk], [honk + gap, 2 * honk + gap]] : [[0, honk]];
  const n = Math.round((spans[spans.length - 1][1] + 0.06) * sr);
  const lowHz = 420 * uniform(rng, 0.96, 1.05);
  const highHz = lowHz * uniform(rng, 1.17, 1.21);
  const amps = harmonicSeries(Math.floor(4200 / highHz), 0.8);
  const drift = smoothNoise(n, rng, 6, sr);
  const resonance = new Svf(sr);
  resonance.tune(2800, 2.1);
  let phaseLow = rng();
  let phaseHigh = rng();
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let envelope = 0;
    for (const [from, to] of spans) {
      if (t >= from && t < to) envelope = Math.min(1, (t - from) / 0.008) * smoothstep((to - t) / 0.04);
    }
    const wobble = 1 + 0.004 * drift[i];
    phaseLow += (lowHz * wobble) / sr;
    phaseHigh += (highHz * wobble) / sr;
    phaseLow -= Math.floor(phaseLow);
    phaseHigh -= Math.floor(phaseHigh);
    resonance.tick(additive(TAU * phaseLow, amps) + 0.85 * additive(TAU * phaseHigh, amps));
    out[i] = resonance.lp * envelope;
  }
  return out;
}

function siren({ rng, sr, motion, durationSec }: Voice): Pcm {
  const duration = clamp(finiteOr(durationSec, 8), 0.5, 120);
  const n = Math.round(duration * sr);
  const highHz = 870 * uniform(rng, 0.97, 1.03);
  const lowHz = 650 * uniform(rng, 0.97, 1.03);
  const half = uniform(rng, 0.55, 0.65);
  const glide = 0.02;
  const amps = harmonicSeries(Math.floor(4500 / highHz), 0.9);
  const wow = smoothNoise(n, rng, 0.4, sr);
  const first = new Svf(sr);
  const second = new Svf(sr);
  let phase = rng();
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const progress = t / duration;
    const slot = Math.floor(t / half);
    const here = slot % 2 === 0 ? highHz : lowHz;
    const before = slot % 2 === 0 ? lowHz : highHz;
    let hz = slot > 0 && t - slot * half < glide ? before + (here - before) * smoothstep((t - slot * half) / glide) : here;
    hz *= (1 + 0.003 * wow[i]) * (motion === "receding" ? 1 - 0.04 * progress : 1);
    phase += hz / sr;
    phase -= Math.floor(phase);
    if ((i & 31) === 0) {
      const cutoff = motion === "approaching" ? 600 * Math.pow(4000 / 600, progress)
        : motion === "receding" ? 4000 * Math.pow(600 / 4000, progress)
          : 4000;
      first.tune(cutoff, 0.7);
      second.tune(cutoff, 0.7);
    }
    first.tick(additive(TAU * phase, amps));
    second.tick(first.lp);
    const level = motion === "approaching" ? 0.02 + 0.98 * Math.pow(progress, 1.4)
      : motion === "receding" ? 0.02 + 0.98 * Math.pow(1 - progress, 1.4)
        : 1;
    out[i] = second.lp * level * edges(t, duration, 0.03, 0.1);
  }
  return out;
}

function crash({ rng, sr, intensity }: Voice): Pcm {
  const n = Math.round(1.1 * sr);
  const noise = band(whiteNoise(n, rng), 800, 6000, sr);
  const debris = Array.from({ length: Math.round(2 + 4 * intensity) }, () => ({
    at: uniform(rng, 0.03, 0.35), amp: uniform(rng, 0.2, 0.5)
  }));
  const pings = Array.from({ length: 3 + Math.round(2 * intensity) }, () => ({
    hz: logUniform(rng, 400, 2200),
    t60: uniform(rng, 0.15, 0.5),
    amp: uniform(rng, 0.12, 0.3) * (0.6 + 0.8 * intensity),
    phase: rng() * TAU
  }));
  const out = new Float32Array(n);
  let thumpPhase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let envelope = Math.min(1, t / 0.002) * decay(t, 0.25);
    for (const piece of debris) {
      const dt = t - piece.at;
      if (dt >= 0) envelope += piece.amp * Math.min(1, dt / 0.001) * decay(dt, 0.06);
    }
    thumpPhase += (40 + 50 * Math.exp(-t / 0.05)) / sr;
    let sample = noise[i] * envelope * (0.7 + 0.5 * intensity);
    sample += 0.9 * Math.sin(TAU * thumpPhase) * Math.min(1, t / 0.003) * decay(t, 0.3);
    for (const ping of pings) {
      sample += ping.amp * Math.sin(TAU * ping.hz * t + ping.phase) * Math.min(1, t / 0.001) * decay(t, ping.t60);
    }
    out[i] = sample;
  }
  return out;
}

function thud({ rng, sr }: Voice): Pcm {
  const n = Math.round(0.6 * sr);
  const body = cascade(butterworth("lowpass", 450, 4, sr), whiteNoise(n, rng));
  const click = cascade([Biquad.lowpass(1800, 0.7, sr)], whiteNoise(n, rng));
  let phase = 0;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (50 + 70 * Math.exp(-t / 0.03)) / sr;
    const attack = Math.min(1, t / 0.002);
    out[i] = 0.9 * Math.sin(TAU * phase) * attack * decay(t, 0.3)
      + 3.2 * body[i] * attack * decay(t, 0.12)
      + 1.2 * click[i] * attack * decay(t, 0.012);
  }
  return out;
}

function glass({ rng, sr, intensity }: Voice): Pcm {
  const n = Math.round(1.1 * sr);
  const count = Math.round(6 + 6 * intensity);
  const starts = [0, ...Array.from({ length: count - 1 }, () => uniform(rng, 0.01, 0.4)).sort((a, b) => a - b)];
  const strengths = starts.map((_, k) => (k === 0 ? 1 : uniform(rng, 0.25, 0.7)));
  const shards = cascade(butterworth("highpass", 3000, 4, sr), whiteNoise(n, rng));
  const partials: { hz: number; t60: number; amp: number; phase: number }[] = [];
  const wanted = randInt(rng, 4, 6);
  for (let tries = 0; partials.length < wanted && tries < 60; tries++) {
    const hz = logUniform(rng, 2000, 7000);
    if (partials.every((p) => Math.abs(Math.log(p.hz / hz)) > 0.08)) {
      partials.push({ hz, t60: uniform(rng, 0.08, 0.25), amp: uniform(rng, 0.2, 0.5), phase: rng() * TAU });
    }
  }
  const out = new Float32Array(n);
  for (let k = 0; k < starts.length; k++) {
    const begin = Math.round(starts[k] * sr);
    for (let i = begin; i < n; i++) {
      const dt = (i - begin) / sr;
      if (dt > 0.1) break;
      out[i] += shards[i] * strengths[k] * 1.4 * Math.min(1, dt / 0.0005) * decay(dt, 0.03);
    }
    for (const partial of partials) {
      const end = Math.min(n, begin + Math.round(partial.t60 * 1.1 * sr));
      for (let i = begin; i < end; i++) {
        const dt = (i - begin) / sr;
        out[i] += strengths[k] * partial.amp * Math.sin(TAU * partial.hz * dt + partial.phase)
          * Math.min(1, dt / 0.0005) * decay(dt, partial.t60);
      }
    }
  }
  return out;
}

/** Adds a raised-cosine rise and fall to env, starting at `start` seconds. */
function addBreathShape(env: Float32Array, sr: number, start: number, rise: number, fall: number, amp: number): void {
  const from = Math.round(start * sr);
  const riseN = Math.max(1, Math.round(rise * sr));
  const fallN = Math.max(1, Math.round(fall * sr));
  for (let k = 0; k < riseN + fallN; k++) {
    const i = from + k;
    if (i < 0 || i >= env.length) continue;
    const s = k < riseN ? Math.sin((Math.PI / 2) * (k / riseN)) : Math.cos((Math.PI / 2) * ((k - riseN) / fallN));
    env[i] += amp * s * s;
  }
}

function breath({ rng, sr, intensity, durationSec }: Voice): Pcm {
  const duration = clamp(finiteOr(durationSec, 4), 0.5, 120);
  const n = Math.round(duration * sr);
  const period = 1.4 - 0.85 * intensity;
  const inhale = new Float32Array(n);
  const exhale = new Float32Array(n);
  for (let cursor = uniform(rng, 0, 0.12); cursor < duration;) {
    const length = period * uniform(rng, 0.92, 1.08);
    const s = length / 1.4;
    addBreathShape(inhale, sr, cursor, 0.35 * s, 0.15 * s, 0.75 * uniform(rng, 0.85, 1));
    addBreathShape(exhale, sr, cursor + 0.5 * s, 0.1 * s, 0.5 * s, uniform(rng, 0.85, 1));
    cursor += length;
  }
  const noise = whiteNoise(n, rng);
  const flutter = smoothNoise(n, rng, 9, sr);
  const rate = uniform(rng, 25, 35);
  const depth = 0.4 * intensity;
  const filter = new Svf(sr);
  const rolloff = new Svf(sr);
  rolloff.tune(3500, 0.7);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if ((i & 15) === 0) filter.tune(1100 + 600 * inhale[i] - 300 * exhale[i], 1);
    filter.tick(noise[i]);
    rolloff.tick(filter.bp);
    const rough = 1 + depth * (0.6 * Math.sin((TAU * rate * i) / sr + 2 * flutter[i]) + 0.4 * flutter[i]);
    out[i] = rolloff.lp * (inhale[i] + exhale[i]) * rough;
  }
  const tail = Math.min(n, Math.round(0.05 * sr));
  for (let k = 0; k < tail; k++) out[n - 1 - k] *= k / tail;
  return out;
}

function gasp({ rng, sr, intensity }: Voice): Pcm {
  const n = Math.round(0.4 * sr);
  const hiss = band(whiteNoise(n, rng), 800, 3500, sr);
  const amps = harmonicSeries(5, 1);
  const formant = Biquad.lowpass(1800, 0.8, sr);
  const baseHz = uniform(rng, 250, 400);
  const voiced = new Float32Array(n);
  const envelope = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const rise = Math.sin((Math.PI / 2) * Math.min(1, t / 0.015));
    const fall = t < 0.08 ? 1 : Math.cos((Math.PI / 2) * Math.min(1, (t - 0.08) / 0.17));
    envelope[i] = rise * rise * fall * fall;
    phase += (baseHz * (1 - 0.06 * Math.min(1, t / 0.25)) * (1 + 0.01 * Math.sin(TAU * 5 * t))) / sr;
    phase -= Math.floor(phase);
    voiced[i] = formant.process(additive(TAU * phase, amps));
  }
  const noise = normalizeRms(hiss, 1);
  const tone = normalizeRms(voiced, 0.05 + 0.45 * intensity);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (noise[i] + tone[i]) * envelope[i];
  return out;
}

function bell({ rng, sr, variant }: Voice): Pcm {
  const strikes = 1 + cycle(variant, 3);
  const spacing = 0.25;
  const n = Math.round((spacing * (strikes - 1) + 1.1) * sr);
  const partials = [
    { hz: 2000 * uniform(rng, 0.96, 1.05), amp: 1, t60: 0.8 },
    { hz: 2700 * uniform(rng, 0.96, 1.05), amp: 0.7, t60: 0.6 },
    { hz: 4100 * uniform(rng, 0.96, 1.05), amp: 0.3, t60: 0.35 }
  ].map((p) => ({ ...p, beat: 1 + uniform(rng, 0.0015, 0.004), phase: rng() * TAU, phase2: rng() * TAU }));
  const out = new Float32Array(n);
  for (let s = 0; s < strikes; s++) {
    const begin = Math.round(spacing * s * (1 + 0.08 * (rng() - 0.5)) * sr);
    const strength = uniform(rng, 0.8, 1);
    for (const p of partials) {
      for (let i = begin; i < n; i++) {
        const dt = (i - begin) / sr;
        if (dt > p.t60 * 1.3) break;
        const ring = 0.6 * Math.sin(TAU * p.hz * dt + p.phase) + 0.4 * Math.sin(TAU * p.hz * p.beat * dt + p.phase2);
        out[i] += strength * p.amp * ring * Math.min(1, dt / 0.0005) * decay(dt, p.t60);
      }
    }
  }
  return out;
}

function alarm({ rng, sr, variant, durationSec }: Voice): Pcm {
  const duration = clamp(finiteOr(durationSec, 5), 0.3, 120);
  const n = Math.round(duration * sr);
  const shift = [1, 1.06, 0.94][cycle(variant, 3)];
  const lowHz = 800 * shift;
  const highHz = 1200 * shift;
  const chirp = 1 / 6;
  const glide = 0.01;
  const amps = harmonicSeries(Math.floor((0.4 * sr) / highHz), 1, true);
  const first = new Svf(sr);
  const second = new Svf(sr);
  first.tune(3000, 0.7);
  second.tune(3000, 0.7);
  let phase = rng();
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const slot = Math.floor(t / chirp);
    const into = t - slot * chirp;
    const here = slot % 2 === 0 ? lowHz : highHz;
    const before = slot % 2 === 0 ? highHz : lowHz;
    const hz = slot > 0 && into < glide ? before + (here - before) * smoothstep(into / glide) : here;
    phase += hz / sr;
    phase -= Math.floor(phase);
    first.tick(additive(TAU * phase, amps));
    second.tick(first.lp);
    out[i] = second.lp * Math.min(1, into / 0.004) * Math.min(1, (chirp - into) / 0.004) * edges(t, duration, 0.01, 0.06);
  }
  return out;
}

const SYNTHS: Record<EventSpec["kind"], (voice: Voice) => Pcm> = {
  passby, horn, siren, crash, thud, glass, breath, gasp, bell, alarm
};

/**
 * One event with its distance treatment applied. Before the treatment the sound peaks at spec.level; afterwards it
 * peaks at level times the distance gain (1, 0.62, 0.35), whatever the low-pass took out. The result is a little
 * longer than the dry sound because of the reverb tail.
 */
export function renderEvent(spec: EventSpec, seed: number, sampleRate = SAMPLE_RATE): Pcm {
  const variant = finiteOr(spec.variant, 0);
  const voice: Voice = {
    rng: createRng(deriveSeed(seed, Math.trunc(variant))),
    sr: sampleRate,
    intensity: clamp(finiteOr(spec.intensity, 0.5), 0, 1),
    variant,
    motion: spec.motion ?? "steady",
    durationSec: spec.durationSec
  };
  const level = clamp(requireFinite(spec.level, "level"), 0, 1);
  const synth = SYNTHS[spec.kind];
  if (!synth) throw new RangeError(`Unknown event kind: ${String(spec.kind)}`);
  const dry = fade(synth(voice), 0, 10, sampleRate);
  const dryPeak = peak(dry);
  for (let i = 0; i < dry.length; i++) dry[i] *= dryPeak > 0 ? level / dryPeak : 0;
  const preset = DISTANCE_PRESETS[clamp(Math.round(finiteOr(spec.distance, 1)), 0, 2)];
  const wet = applyDistance(dry, { ...preset, gain: 1 }, sampleRate);
  const wetPeak = peak(wet);
  for (let i = 0; i < wet.length; i++) wet[i] *= wetPeak > 0 ? (level * preset.gain) / wetPeak : 0;
  return wet;
}
