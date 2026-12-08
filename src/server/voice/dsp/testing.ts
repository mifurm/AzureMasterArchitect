/** Test-only helpers: a radix-2 FFT and the spectral measurements the DSP tests share. Not exported from index.ts. */

export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const angle = (-2 * Math.PI * k) / size;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const a = start + k;
        const b = a + half;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

export interface Spectrum {
  /** Mean Hann-windowed power per bin, bins 0..size/2. */
  power: Float64Array;
  binHz: number;
}

/** Welch estimate: Hann window, 50% overlap, segments of `size` samples (a power of two). */
export function spectrum(x: Float32Array, sampleRate: number, size = 8192): Spectrum {
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const power = new Float64Array(size / 2 + 1);
  let segments = 0;
  for (let start = 0; start === 0 || start + size <= x.length; start += size / 2) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let i = 0; i < size && start + i < x.length; i++) re[i] = x[start + i] * window[i];
    fft(re, im);
    for (let k = 0; k <= size / 2; k++) power[k] += re[k] * re[k] + im[k] * im[k];
    segments++;
  }
  for (let k = 0; k < power.length; k++) power[k] /= segments;
  return { power, binHz: sampleRate / size };
}

export function bandPower(s: Spectrum, loHz: number, hiHz: number): number {
  let sum = 0;
  for (let k = 0; k < s.power.length; k++) {
    const hz = k * s.binHz;
    if (hz >= loHz && hz < hiHz) sum += s.power[k];
  }
  return sum;
}

export function peakHz(s: Spectrum, loHz: number, hiHz: number): number {
  let best = -1;
  let bestPower = -1;
  for (let k = 0; k < s.power.length; k++) {
    const hz = k * s.binHz;
    if (hz >= loHz && hz <= hiHz && s.power[k] > bestPower) {
      bestPower = s.power[k];
      best = hz;
    }
  }
  return best;
}

export const powerDb = (ratio: number): number => 10 * Math.log10(ratio);

/** RMS of consecutive windows of windowSec seconds. */
export function envelope(x: Float32Array, sampleRate: number, windowSec: number): Float64Array {
  const size = Math.max(1, Math.round(windowSec * sampleRate));
  const out = new Float64Array(Math.floor(x.length / size));
  for (let w = 0; w < out.length; w++) {
    let sum = 0;
    for (let i = w * size; i < (w + 1) * size; i++) sum += x[i] * x[i];
    out[w] = Math.sqrt(sum / size);
  }
  return out;
}

export function percentile(values: ArrayLike<number>, p: number): number {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

export function sine(hz: number, seconds: number, sampleRate: number, amplitude = 1): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * sampleRate) }, (_, i) =>
    amplitude * Math.sin((2 * Math.PI * hz * i) / sampleRate));
}

export const sameBytes = (a: Float32Array, b: Float32Array): boolean =>
  a.length === b.length && Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));

export const allFinite = (x: Float32Array): boolean => x.every((v) => Number.isFinite(v));
