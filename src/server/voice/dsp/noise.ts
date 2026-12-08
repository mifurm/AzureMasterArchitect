import type { Rng } from "./rng.js";
import { SAMPLE_RATE, type Pcm } from "./types.js";

const unitRms = (x: Float32Array): Float32Array => {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
  const level = Math.sqrt(sum / Math.max(1, x.length));
  if (level > 0) for (let i = 0; i < x.length; i++) x[i] /= level;
  return x;
};

/** Uniform white noise in [-1, 1). */
export function whiteNoise(n: number, rng: Rng): Pcm {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  return out;
}

/**
 * Pink noise (-3 dB per octave) with unit RMS: octave-spaced one-pole low-passes,
 * each weighted by 1/sqrt(corner), which stays flat within about 0.1 dB.
 */
export function pinkNoise(n: number, rng: Rng, sampleRate = SAMPLE_RATE): Pcm {
  const poles: number[] = [];
  const weights: number[] = [];
  for (let corner = 5; corner < sampleRate * 0.45; corner *= 2) {
    const pole = Math.exp((-2 * Math.PI * corner) / sampleRate);
    poles.push(pole);
    weights.push((1 - pole) / Math.sqrt(corner));
  }
  const stages = poles.length;
  const state = new Float64Array(stages);
  const warmup = Math.round(sampleRate * 0.5);
  const out = new Float32Array(n);
  for (let i = -warmup; i < n; i++) {
    const w = rng() * 2 - 1;
    let sum = 0;
    for (let s = 0; s < stages; s++) {
      state[s] = poles[s] * state[s] + w;
      sum += weights[s] * state[s];
    }
    if (i >= 0) out[i] = sum;
  }
  return unitRms(out);
}

/** Brown noise (-6 dB per octave above 12 Hz) with unit RMS. */
export function brownNoise(n: number, rng: Rng, sampleRate = SAMPLE_RATE): Pcm {
  const pole = Math.exp((-2 * Math.PI * 12) / sampleRate);
  const warmup = Math.round(sampleRate * 0.25);
  const out = new Float32Array(n);
  let y = 0;
  for (let i = -warmup; i < n; i++) {
    y = pole * y + (1 - pole) * (rng() * 2 - 1);
    if (i >= 0) out[i] = y;
  }
  return unitRms(out);
}

/**
 * Slow random wander in [-1, 1]: random targets about 1/rateHz apart (irregularly),
 * joined by smooth ramps. Used for gusts, swells and level wobble.
 */
export function smoothNoise(n: number, rng: Rng, rateHz: number, sampleRate = SAMPLE_RATE): Float32Array {
  const out = new Float32Array(n);
  const step = Math.max(2, sampleRate / Math.max(rateHz, 1e-3));
  let from = rng() * 2 - 1;
  let to = rng() * 2 - 1;
  let segLen = step * (0.6 + 0.8 * rng());
  let segStart = -rng() * segLen;
  for (let i = 0; i < n; i++) {
    while (i >= segStart + segLen) {
      segStart += segLen;
      segLen = step * (0.6 + 0.8 * rng());
      from = to;
      to = rng() * 2 - 1;
    }
    const u = (i - segStart) / segLen;
    out[i] = from + (to - from) * (u * u * (3 - 2 * u));
  }
  return out;
}
