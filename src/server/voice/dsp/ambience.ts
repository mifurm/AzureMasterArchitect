import { Svf, butterworth, cascade } from "./biquad.js";
import { renderEvent } from "./events.js";
import {
  clamp, dbToGain, fade, finiteOr, limit, mixInto, normalizeRms, peak, requireFinite, resample, rms
} from "./levels.js";
import { brownNoise, pinkNoise, smoothNoise, whiteNoise } from "./noise.js";
import { createRng, deriveSeed, exponential, logUniform, uniform, type Rng } from "./rng.js";
import { SAMPLE_RATE, type AmbienceSpec, type BedKind, type BedSpec, type Pcm } from "./types.js";

const TAU = 2 * Math.PI;

/** A bed is synthesised at its own, usually lower, rate and interpolated up; every bed is band-limited well below it. */
interface Run {
  n: number;
  sr: number;
  rng: Rng;
  intensity: number;
}

const lowpass4 = (x: Pcm, hz: number, sr: number): Pcm => cascade(butterworth("lowpass", hz, 4, sr), x);
const highpass4 = (x: Pcm, hz: number, sr: number): Pcm => cascade(butterworth("highpass", hz, 4, sr), x);

/** Random gaussian bumps at about `perSecond` per second: vehicles passing inside a bed. */
function swellEnvelope(n: number, sr: number, rng: Rng, perSecond: number, strength: number): Float32Array {
  const env = new Float32Array(n);
  const duration = n / sr;
  for (let at = exponential(rng, 1 / perSecond); at < duration + 4; at += exponential(rng, 1 / perSecond)) {
    const sigma = uniform(rng, 0.7, 2.2);
    const amp = strength * uniform(rng, 0.6, 1.4);
    const from = Math.max(0, Math.floor((at - 3.5 * sigma) * sr));
    const to = Math.min(n, Math.ceil((at + 3.5 * sigma) * sr));
    for (let i = from; i < to; i++) {
      const z = (i / sr - at) / sigma;
      env[i] += amp * Math.exp(-0.5 * z * z);
    }
  }
  return env;
}

function traffic({ n, sr, rng, intensity }: Run): Pcm {
  const pink = pinkNoise(n, rng, sr);
  const brown = brownNoise(n, rng, sr);
  const body = new Float32Array(n);
  for (let i = 0; i < n; i++) body[i] = pink[i] + 0.35 * brown[i];
  const rumble = lowpass4(body, 450, sr);
  const hiss = lowpass4(pinkNoise(n, rng, sr), uniform(rng, 600, 900), sr);
  const wander = smoothNoise(n, rng, uniform(rng, 0.1, 0.5), sr);
  const swell = swellEnvelope(n, sr, rng, 0.03 + 0.17 * intensity, 0.6 + 1.2 * intensity);
  const depthDb = 2.5 + 6.5 * intensity;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = dbToGain(depthDb * wander[i]) * (rumble[i] * (1 + 0.5 * swell[i]) + hiss[i] * (0.4 + swell[i]));
  }
  return highpass4(out, 50, sr);
}

function wind({ n, sr, rng, intensity }: Run): Pcm {
  const noise = highpass4(lowpass4(pinkNoise(n, rng, sr), 800, sr), 80, sr);
  const slow = smoothNoise(n, rng, 0.05 + 0.1 * intensity, sr);
  const quick = smoothNoise(n, rng, 0.2 + 0.2 * intensity, sr);
  const buffet = smoothNoise(n, rng, 7 + 6 * intensity, sr);
  const flutter = 0.25 + 0.5 * intensity;
  const filter = new Svf(sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const gust = Math.pow(clamp((0.55 * slow[i] + 0.45 * quick[i] + 0.2) / 1.2, 0, 1), 1.8) + 0.004;
    if ((i & 31) === 0) filter.tune(250 + 550 * gust, 0.7);
    filter.tick(noise[i] * gust * (1 + flutter * buffet[i]));
    out[i] = filter.lp;
  }
  return out;
}

/** One synthetic talker: voiced and breathy syllables with moving formants and a wandering pitch, unit RMS. */
function talker(n: number, sr: number, rng: Rng, intensity: number): Pcm {
  const duration = n / sr;
  const baseHz = logUniform(rng, 95, 250);
  const rate = uniform(rng, 3, 7);
  const pauseChance = 0.26 - 0.1 * intensity;
  interface Syllable { start: number; end: number; amp: number; hz: number; f1: number; f2: number; f3: number; breathy: number }
  const syllables: Syllable[] = [];
  for (let at = uniform(rng, 0, 0.6); at < duration + 1;) {
    const length = (1 / rate) * uniform(rng, 0.7, 1);
    syllables.push({
      start: at,
      end: at + length,
      amp: uniform(rng, 0.55, 1),
      hz: baseHz * Math.pow(2, uniform(rng, -0.2, 0.25)),
      f1: uniform(rng, 400, 800),
      f2: uniform(rng, 1000, 1800),
      f3: uniform(rng, 2300, 3000),
      breathy: rng() < 0.2 ? uniform(rng, 0.6, 1.2) : 0.12
    });
    at += length;
    if (rng() < pauseChance) at += rng() < 0.75 ? uniform(rng, 0.07, 0.22) : uniform(rng, 0.3, 0.7);
    else at += uniform(rng, 0, 0.3 / rate);
  }
  const smoothing = 1 - Math.exp(-1 / (0.03 * sr));
  const tiltCoef = 1 - Math.exp((-TAU * 1200) / sr);
  let tilt = 0;
  const bank = [new Svf(sr), new Svf(sr), new Svf(sr)];
  const out = new Float32Array(n);
  let index = 0;
  let phase = rng();
  const vibratoPhase = rng() * TAU;
  let hz = baseHz;
  let f1 = 600;
  let f2 = 1400;
  let f3 = 2600;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    while (index < syllables.length - 1 && t >= syllables[index].end) index++;
    const s = syllables[index];
    const into = t - s.start;
    let envelope = 0;
    if (into >= 0 && t < s.end) {
      const length = s.end - s.start;
      envelope = s.amp * Math.sin((Math.PI / 2) * Math.min(1, into / 0.025)) ** 2
        * Math.cos((Math.PI / 2) * Math.max(0, (into - 0.6 * length) / (0.4 * length))) ** 2;
    }
    if (t >= s.start - 0.05) {
      hz += (s.hz - hz) * smoothing;
      f1 += (s.f1 - f1) * smoothing;
      f2 += (s.f2 - f2) * smoothing;
      f3 += (s.f3 - f3) * smoothing;
    }
    if ((i & 15) === 0) {
      bank[0].tune(f1, 5);
      bank[1].tune(f2, 7);
      bank[2].tune(f3, 9);
    }
    phase += (hz * (1 + 0.015 * Math.sin(TAU * 5.2 * t + vibratoPhase))) / sr;
    phase -= Math.floor(phase);
    const voiced = (2 * phase - 1) * envelope;
    tilt += (voiced - tilt) * tiltCoef;
    const source = tilt + (rng() * 2 - 1) * s.breathy * envelope;
    bank[0].tick(source);
    bank[1].tick(source);
    bank[2].tick(source);
    out[i] = bank[0].bp + 0.65 * bank[1].bp + 0.4 * bank[2].bp;
  }
  return normalizeRms(out, 1);
}

function crowd({ n, sr, rng, intensity }: Run): Pcm {
  const talkers = 4 + Math.round(2 * intensity);
  const out = new Float32Array(n);
  for (let t = 0; t < talkers; t++) {
    const voice = talker(n, sr, rng, intensity);
    const gain = uniform(rng, 0.55, 1);
    for (let i = 0; i < n; i++) out[i] += voice[i] * gain;
  }
  // Murmur from further back, so the room never goes dead silent when every talker pauses at once.
  const murmur = normalizeRms(highpass4(lowpass4(pinkNoise(n, rng, sr), 3000, sr), 150, sr), rms(out) * 0.18);
  for (let i = 0; i < n; i++) out[i] += murmur[i];
  return out;
}

function engine({ n, sr, rng, intensity }: Run): Pcm {
  const idleHz = uniform(rng, 26, 30);
  const count = Math.floor(400 / idleHz);
  const size = 2048;
  const table = new Float64Array(size);
  for (let k = 1; k <= count; k++) {
    const amp = k === 1 ? 1 : Math.pow(k, -0.85) * uniform(rng, 0.6, 1);
    const phase = uniform(rng, -0.8, 0.8);
    for (let j = 0; j < size; j++) table[j] += amp * Math.sin((TAU * k * j) / size + phase);
  }
  const drift = smoothNoise(n, rng, 0.6, sr);
  const jitter = smoothNoise(n, rng, 6, sr);
  const wobble = smoothNoise(n, rng, 0.5, sr);
  const wobbleDepth = 0.08 + 0.12 * intensity;
  const out = new Float32Array(n);
  let phase = rng();
  for (let i = 0; i < n; i++) {
    phase += (idleHz * (1 + 0.012 * drift[i] + 0.004 * jitter[i])) / sr;
    phase -= Math.floor(phase);
    const at = phase * size;
    const j = Math.floor(at);
    const a = table[j];
    const b = table[(j + 1) % size];
    out[i] = (a + (b - a) * (at - j)) * (1 + wobbleDepth * wobble[i]);
  }
  const body = normalizeRms(out, 1);
  const rattle = normalizeRms(lowpass4(whiteNoise(n, rng), 500, sr), 0.35);
  for (let i = 0; i < n; i++) body[i] += rattle[i];
  return body;
}

function hum({ n, sr, rng }: Run): Pcm {
  const wobble = smoothNoise(n, rng, 0.08, sr);
  const amps = [1, 0.5, 0.22];
  const phases = amps.map(() => rng() * TAU);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += (50 * (1 + 0.0004 * wobble[i])) / sr;
    phase -= Math.floor(phase);
    let sum = 0;
    for (let k = 0; k < amps.length; k++) sum += amps[k] * Math.sin(TAU * (k + 1) * phase + phases[k]);
    out[i] = sum * (1 + 0.06 * wobble[i]);
  }
  return out;
}

/** Relay ticks and tocks, about 1.5 per second: a damped 1.5-2.5 kHz resonance on a very short noise click. */
function hazard({ n, sr, rng }: Run): Pcm {
  const out = new Float32Array(n);
  const period = (sr / 1.5) * uniform(rng, 0.97, 1.03);
  const length = Math.round(0.014 * sr);
  let tock = rng() < 0.5;
  for (let at = uniform(rng, 0.05, 0.4) * sr; at < n; at += period * uniform(rng, 0.995, 1.005)) {
    const start = Math.round(at);
    const hz = tock ? uniform(rng, 2100, 2400) : uniform(rng, 1600, 1900);
    const strength = (tock ? 0.85 : 1) * uniform(rng, 0.95, 1.05);
    const ring = tock ? 0.0018 : 0.0024;
    const phase = rng() * TAU;
    for (let k = 0; k < length && start + k < n; k++) {
      const t = k / sr;
      out[start + k] += strength * (Math.sin(TAU * hz * t + phase) * Math.exp(-t / ring)
        + 0.8 * (rng() * 2 - 1) * Math.exp(-t / 0.0007));
    }
    tock = !tock;
  }
  return out;
}

function room({ n, sr, rng }: Run): Pcm {
  return highpass4(lowpass4(pinkNoise(n, rng, sr), uniform(rng, 1500, 2000), sr), 60, sr);
}

const BEDS: Record<BedKind, { rate: number; synth: (run: Run) => Pcm }> = {
  traffic: { rate: 4000, synth: traffic },
  wind: { rate: 4000, synth: wind },
  crowd: { rate: 8000, synth: crowd },
  engine: { rate: 4000, synth: engine },
  hum: { rate: 4000, synth: hum },
  hazard: { rate: Infinity, synth: hazard },
  room: { rate: 8000, synth: room }
};

const unknownBed = (kind: string): never => {
  throw new RangeError(`Unknown bed kind: ${kind}`);
};

function renderBed(bed: BedSpec, seed: number, sr: number, total: number): { start: number; samples: Pcm } | null {
  const start = Math.max(0, Math.round(bed.fromSec * sr));
  const end = Math.min(total, Math.round(bed.toSec * sr));
  const length = end - start;
  if (!(length > 0) || !(bed.rms > 0)) return null;
  const { rate, synth } = BEDS[bed.kind] ?? unknownBed(bed.kind);
  const synthRate = Math.min(sr, rate);
  const raw = synth({
    n: Math.ceil((length * synthRate) / sr) + 4,
    sr: synthRate,
    rng: createRng(seed),
    intensity: clamp(finiteOr(bed.intensity, 0.5), 0, 1)
  });
  const full = synthRate === sr ? raw.subarray(0, length) : resample(raw, synthRate / sr).subarray(0, length);
  const fadeMs = Math.min(Math.max(0, finiteOr(bed.fadeSec, 1.5)), length / sr / 2) * 1000;
  return { start, samples: normalizeRms(fade(full, fadeMs, fadeMs, sr), bed.rms) };
}

/**
 * Renders the environment of a call as one mono track of ceil(durationSec * sampleRate) samples:
 * continuous beds (faded in and out, each scaled to its own RMS) plus one-shot events. The result is deterministic
 * for a given spec and never exceeds 0.98 in magnitude.
 */
export function renderAmbience(spec: AmbienceSpec): Pcm {
  const sr = spec.sampleRate ?? SAMPLE_RATE;
  const total = Math.max(0, Math.ceil(requireFinite(spec.durationSec, "durationSec") * sr));
  const out = new Float32Array(total);
  if (total === 0) return out;
  spec.beds.forEach((bed, index) => {
    const rendered = renderBed(bed, deriveSeed(spec.seed, 1, index), sr, total);
    if (rendered) mixInto(out, rendered.samples, rendered.start);
  });
  spec.events.forEach((event, index) => {
    const at = Math.round(event.atSec * sr);
    if (!Number.isFinite(at) || at >= total) return;
    mixInto(out, renderEvent(event, deriveSeed(spec.seed, 2, index), sr), at);
  });
  return peak(out) > 0.98 ? limit(out, 0.98, sr) : out;
}
