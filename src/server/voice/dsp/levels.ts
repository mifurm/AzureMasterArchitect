import { butterworth, cascade } from "./biquad.js";
import { SAMPLE_RATE, type Pcm } from "./types.js";

export const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));
export const dbToGain = (db: number): number => Math.pow(10, db / 20);
export const gainToDb = (gain: number): number => 20 * Math.log10(Math.max(gain, 1e-12));

export function requireFinite(value: number, name: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be a finite number, got ${value}`);
  return value;
}

/** For optional knobs: undefined and NaN fall back to the default. */
export const finiteOr = (value: number | undefined, fallback: number): number =>
  value !== undefined && Number.isFinite(value) ? value : fallback;

const requirePositive = (value: number, name: string): number => {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be a positive number, got ${value}`);
  return value;
};

/** Returns x itself when every sample is finite, otherwise a copy with NaN and Infinity replaced by 0. Never mutate the result. */
export function finiteSamples(x: Pcm): Pcm {
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (v - v !== 0) {
      const copy = Float32Array.from(x);
      for (let j = i; j < copy.length; j++) if (copy[j] - copy[j] !== 0) copy[j] = 0;
      return copy;
    }
  }
  return x;
}

export function rms(x: Pcm, from = 0, to = x.length): number {
  const start = Math.max(0, Math.floor(from));
  const end = Math.min(x.length, Math.floor(to));
  if (!(end > start)) return 0;
  let sum = 0;
  for (let i = start; i < end; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / (end - start));
}

export function peak(x: Pcm): number {
  let max = 0;
  for (let i = 0; i < x.length; i++) {
    const v = Math.abs(x[i]);
    if (v > max) max = v;
  }
  return max;
}

export function normalizeRms(x: Pcm, targetRms: number): Pcm {
  requireFinite(targetRms, "targetRms");
  const src = finiteSamples(x);
  const out = Float32Array.from(src);
  const current = rms(src);
  if (current < 1e-12) return out;
  const gain = Math.max(0, targetRms) / current;
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}

/** Drops leading and trailing stretches quieter than thresholdDb (dBFS, 5 ms frames) and keeps keepMs around the rest. */
export function trimSilence(x: Pcm, thresholdDb = -45, keepMs = 40, sampleRate = SAMPLE_RATE): Pcm {
  const src = finiteSamples(x);
  const threshold = dbToGain(thresholdDb);
  const frame = Math.max(1, Math.round(sampleRate * 0.005));
  let first = -1;
  let last = -1;
  for (let start = 0; start < src.length; start += frame) {
    const end = Math.min(src.length, start + frame);
    if (rms(src, start, end) >= threshold) {
      if (first < 0) first = start;
      last = end;
    }
  }
  if (first < 0) return new Float32Array(0);
  const keep = Math.max(0, Math.round((keepMs * sampleRate) / 1000));
  return src.slice(Math.max(0, first - keep), Math.min(src.length, last + keep));
}

export function fade(x: Pcm, inMs: number, outMs: number, sampleRate = SAMPLE_RATE): Pcm {
  const out = Float32Array.from(finiteSamples(x));
  const n = out.length;
  const fadeIn = Math.min(n, Math.max(0, Math.round((inMs * sampleRate) / 1000)));
  const fadeOut = Math.min(n, Math.max(0, Math.round((outMs * sampleRate) / 1000)));
  for (let i = 0; i < fadeIn; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeIn);
  for (let k = 0; k < fadeOut; k++) out[n - 1 - k] *= 0.5 - 0.5 * Math.cos((Math.PI * k) / fadeOut);
  return out;
}

/**
 * Varispeed: ratio > 1 plays faster, which shortens the signal and raises its pitch.
 * Catmull-Rom interpolation; speeding up first low-passes so nothing folds back.
 */
export function resample(x: Pcm, ratio: number): Pcm {
  requirePositive(ratio, "ratio");
  const n = x.length;
  if (n === 0) return new Float32Array(0);
  const finite = finiteSamples(x);
  if (ratio === 1) return Float32Array.from(finite);
  const src = ratio > 1 ? cascade(butterworth("lowpass", 0.45 / ratio, 4, 1), finite) : finite;
  const outLength = Math.floor((n - 1) / ratio) + 1;
  const out = new Float32Array(outLength);
  for (let j = 0; j < outLength; j++) {
    const pos = j * ratio;
    const i = Math.floor(pos);
    const f = pos - i;
    const p0 = src[Math.max(0, i - 1)];
    const p1 = src[i];
    const p2 = src[Math.min(n - 1, i + 1)];
    const p3 = src[Math.min(n - 1, i + 2)];
    out[j] = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
  }
  return out;
}

const KERNEL_ZEROS = 16;
const KERNEL_STEPS = 512;
const KERNEL_BETA = 8;
let kernelTable: Float64Array | null = null;

const besselI0 = (x: number): number => {
  let sum = 1;
  let term = 1;
  for (let k = 1; k < 60; k++) {
    term *= (x / (2 * k)) * (x / (2 * k));
    sum += term;
    if (term < 1e-14 * sum) break;
  }
  return sum;
};

const kernel = (): Float64Array => {
  if (kernelTable) return kernelTable;
  const table = new Float64Array(KERNEL_ZEROS * KERNEL_STEPS + 2);
  const norm = besselI0(KERNEL_BETA);
  for (let k = 0; k < table.length; k++) {
    const tau = k / KERNEL_STEPS;
    const sinc = tau === 0 ? 1 : Math.sin(Math.PI * tau) / (Math.PI * tau);
    const r = tau / KERNEL_ZEROS;
    table[k] = r >= 1 ? 0 : (sinc * besselI0(KERNEL_BETA * Math.sqrt(1 - r * r))) / norm;
  }
  kernelTable = table;
  return table;
};

/** Band-limited sample-rate conversion with a Kaiser-windowed sinc, low-passing at 96% of the lower Nyquist. */
export function resampleTo(x: Pcm, fromRate: number, toRate: number): Pcm {
  requirePositive(fromRate, "fromRate");
  requirePositive(toRate, "toRate");
  const src = finiteSamples(x);
  const n = src.length;
  if (n === 0 || fromRate === toRate) return Float32Array.from(src);
  const ratio = toRate / fromRate;
  const outLength = Math.round(n * ratio);
  const scale = Math.min(1, ratio) * 0.96;
  const halfWidth = KERNEL_ZEROS / scale;
  const table = kernel();
  const out = new Float32Array(outLength);
  for (let j = 0; j < outLength; j++) {
    const pos = j / ratio;
    const lo = Math.max(0, Math.ceil(pos - halfWidth));
    const hi = Math.min(n - 1, Math.floor(pos + halfWidth));
    let acc = 0;
    for (let i = lo; i <= hi; i++) {
      const t = Math.abs(i - pos) * scale * KERNEL_STEPS;
      const idx = Math.floor(t);
      const a = table[idx];
      acc += src[i] * (a + (table[idx + 1] - a) * (t - idx));
    }
    out[j] = acc * scale;
  }
  return out;
}

/** Peak-normalised tanh soft clip: 0 leaves the signal alone, 1 is a hard, loud overdrive. Full scale stays full scale. */
export function distort(x: Pcm, drive: number): Pcm {
  const src = finiteSamples(x);
  const out = Float32Array.from(src);
  const amount = clamp(requireFinite(drive, "drive"), 0, 1);
  if (amount === 0) return out;
  const k = 10 * amount;
  const norm = 1 / Math.tanh(k);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(k * src[i]) * norm;
  return out;
}

/** Largest float32 that is not above value, so a stored sample can never exceed a ceiling given in double precision. */
const floatAtOrBelow = (value: number): number => {
  const rounded = Math.fround(value);
  if (rounded <= value) return rounded;
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, rounded);
  view.setUint32(0, view.getUint32(0) - 1);
  return view.getFloat32(0);
};

/**
 * Look-ahead peak limiter: the gain starts falling 5 ms before a peak, so the output never
 * exceeds the ceiling, and recovers over about 80 ms.
 */
export function limit(x: Pcm, ceiling = 0.89, sampleRate = SAMPLE_RATE): Pcm {
  requirePositive(ceiling, "ceiling");
  const src = finiteSamples(x);
  const n = src.length;
  const out = new Float32Array(n);
  if (n === 0) return out;
  const hard = floatAtOrBelow(ceiling);
  const ahead = Math.max(1, Math.round(sampleRate * 0.005));
  const releaseCoef = 1 - Math.exp(-1 / (0.08 * sampleRate));

  const need = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.abs(src[i]);
    need[i] = a > ceiling ? ceiling / a : 1;
  }

  // Minimum of the needed gain over the next `ahead` samples (monotonic deque), then fast attack / slow release.
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const held = new Float64Array(n);
  let previous = 1;
  for (let i = 0; i < n; i++) {
    const incoming = Math.min(n - 1, i + ahead);
    if (i === 0) {
      for (let k = 0; k <= incoming; k++) {
        while (tail > head && need[queue[tail - 1]] >= need[k]) tail--;
        queue[tail++] = k;
      }
    } else if (i + ahead < n) {
      while (tail > head && need[queue[tail - 1]] >= need[incoming]) tail--;
      queue[tail++] = incoming;
    }
    while (queue[head] < i) head++;
    const lookahead = need[queue[head]];
    previous = Math.min(lookahead, previous + (1 - previous) * releaseCoef);
    held[i] = previous;
  }

  // Averaging the held gain over the preceding `ahead` samples turns the instant drop into a ramp that ends exactly at the peak.
  const sums = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sums[i + 1] = sums[i] + held[i];
  const span = ahead + 1;
  for (let i = 0; i < n; i++) {
    const total = i >= ahead ? sums[i + 1] - sums[i - ahead] : (ahead - i) * held[0] + sums[i + 1];
    const y = src[i] * (total / span);
    out[i] = y > hard ? hard : y < -hard ? -hard : y;
  }
  return out;
}

export interface DuckWindow {
  fromSec: number;
  toSec: number;
}

/**
 * Lowers x by gainDb inside each window. The gain eases down over attackMs ending at the window start
 * and back up over releaseMs after its end, so the dip is complete before the thing it makes room for begins.
 */
export function duck(
  x: Pcm, windows: readonly DuckWindow[], gainDb: number, attackMs: number, releaseMs: number, sampleRate = SAMPLE_RATE
): Pcm {
  const src = finiteSamples(x);
  const out = Float32Array.from(src);
  const n = out.length;
  const target = dbToGain(Math.min(0, requireFinite(gainDb, "gainDb")));
  if (n === 0 || windows.length === 0 || target >= 1) return out;
  const attack = Math.max(0, Math.round((attackMs * sampleRate) / 1000));
  const release = Math.max(0, Math.round((releaseMs * sampleRate) / 1000));
  const curve = new Float32Array(n).fill(1);
  const ease = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u);
  for (const window of windows) {
    const from = Math.round(window.fromSec * sampleRate);
    const to = Math.round(window.toSec * sampleRate);
    if (!(to > from)) continue;
    const begin = Math.max(0, from - attack);
    const end = Math.min(n, to + release);
    for (let i = begin; i < end; i++) {
      let g = target;
      if (i < from) g = 1 - (1 - target) * ease((i - (from - attack) + 1) / (attack + 1));
      else if (i >= to) g = target + (1 - target) * ease((i - to + 1) / (release + 1));
      if (g < curve[i]) curve[i] = g;
    }
  }
  for (let i = 0; i < n; i++) out[i] *= curve[i];
  return out;
}

/** Adds gain * src into dest starting at atSample. Parts outside dest are dropped; it never throws. */
export function mixInto(dest: Pcm, src: Pcm, atSample: number, gain = 1): void {
  if (!Number.isFinite(atSample) || !Number.isFinite(gain)) return;
  const start = Math.round(atSample);
  const from = Math.max(0, -start);
  const to = Math.min(src.length, dest.length - start);
  for (let i = from; i < to; i++) {
    const v = src[i];
    if (v - v === 0) dest[start + i] += v * gain;
  }
}
