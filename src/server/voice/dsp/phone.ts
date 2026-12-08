import { Biquad, DEFAULT_Q, butterworth, cascade } from "./biquad.js";
import {
  clamp, dbToGain, finiteSamples, gainToDb, limit, normalizeRms, peak, requireFinite, rms
} from "./levels.js";
import { whiteNoise } from "./noise.js";
import { createRng, deriveSeed, exponential, randInt, uniform, type Rng } from "./rng.js";
import { SAMPLE_RATE, type PhoneLineSpec, type Pcm } from "./types.js";

const DROPOUT_FADE_SEC = 0.004;
const STUTTER_GRAIN_SEC = 0.02;
const STUTTER_FADE_SEC = 0.002;
const STUTTER_GAINS = [0.8, 0.55, 0.35, 0.2];
const MAX_MAKEUP_DB = 18;

/**
 * Feed-forward compressor with a 6 dB soft knee and an RMS-ish detector (5 ms attack, 120 ms release).
 * The threshold sits 6 dB under the signal's own RMS (about -26 dBFS for speech at -20 dBFS), so the
 * amount of squashing does not depend on how loud the caller happened to render the input.
 */
function compress(x: Pcm, ratio: number, sampleRate: number): Pcm {
  const out = new Float32Array(x.length);
  const thresholdDb = gainToDb(rms(x)) - 6;
  const slope = 1 - 1 / ratio;
  const attack = 1 - Math.exp(-1 / (0.005 * sampleRate));
  const release = 1 - Math.exp(-1 / (0.12 * sampleRate));
  const knee = 6;
  let power = 0;
  for (let i = 0; i < x.length; i++) {
    const s = x[i];
    const instant = s * s;
    power += (instant > power ? attack : release) * (instant - power);
    const over = 10 * Math.log10(power + 1e-12) - thresholdDb;
    if (over <= -knee / 2) {
      out[i] = s;
    } else {
      const reductionDb = over >= knee / 2 ? slope * over : (slope * (over + knee / 2) * (over + knee / 2)) / (2 * knee);
      out[i] = s * dbToGain(-reductionDb);
    }
  }
  return out;
}

/** tanh soft clip scaled to the signal's own level (4x RMS counts as full scale), with unity gain for small signals. */
function saturate(x: Pcm, amount: number): Pcm {
  const reference = 4 * rms(x);
  if (amount <= 0 || reference <= 0) return x;
  const drive = 1 + 4 * amount;
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = (reference * Math.tanh((drive * x[i]) / reference)) / drive;
  return out;
}

/** Narrowband codec: low-pass at 0.45 * rate, decimate, then linear interpolation back up, which leaves a little aliasing. */
function codec(x: Pcm, codecRate: number, sampleRate: number): Pcm {
  if (!(codecRate > 0) || codecRate >= sampleRate || x.length < 2) return x;
  const filtered = cascade(butterworth("lowpass", 0.45 * codecRate, 4, sampleRate), x);
  const step = sampleRate / codecRate;
  const n = x.length;
  const low = new Float32Array(Math.floor((n - 1) / step) + 1);
  for (let j = 0; j < low.length; j++) {
    const pos = j * step;
    const i = Math.min(n - 2, Math.floor(pos));
    low[j] = filtered[i] + (filtered[i + 1] - filtered[i]) * (pos - i);
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const pos = i / step;
    const j = Math.min(low.length - 2, Math.floor(pos));
    out[i] = j < 0 ? low[0] : low[j] + (low[j + 1] - low[j]) * (pos - j);
  }
  return out;
}

/** The transmission band: 4th-order high-pass, a +3 dB presence lift near 1.4 kHz and a steep 12th-order low-pass. */
function bandLimit(x: Pcm, lowHz: number, highHz: number, sampleRate: number): Pcm {
  const filters = [
    ...butterworth("highpass", lowHz, 4, sampleRate),
    Biquad.peaking(1400, 0.9, 3, sampleRate),
    ...butterworth("lowpass", highHz, 12, sampleRate)
  ];
  return cascade(filters, x);
}

interface Gap {
  start: number;
  end: number;
}

function planDropouts(n: number, spec: PhoneLineSpec, rng: Rng, sampleRate: number): Gap[] {
  const perMinute = requireFinite(spec.dropoutsPerMinute, "dropoutsPerMinute");
  if (perMinute <= 0 || n === 0) return [];
  const minMs = Math.max(0, Math.min(spec.dropoutMs[0], spec.dropoutMs[1]));
  const maxMs = Math.max(minMs, spec.dropoutMs[0], spec.dropoutMs[1]);
  const spacingSec = 60 / perMinute;
  // The clock restarts after each gap, so shorten the wait by the average gap to keep the nominal rate.
  const waitSec = Math.max(spacingSec - (minMs + maxMs) / 2000, spacingSec * 0.3);
  const gaps: Gap[] = [];
  let at = exponential(rng, spacingSec) * sampleRate;
  while (at < n) {
    const length = Math.max(1, Math.round((uniform(rng, minMs, maxMs) * sampleRate) / 1000));
    const start = Math.floor(at);
    const end = Math.min(n, start + length);
    gaps.push({ start, end });
    at = end + exponential(rng, waitSec) * sampleRate;
  }
  return gaps;
}

function applyDropouts(x: Pcm, spec: PhoneLineSpec, seed: number, sampleRate: number): Pcm {
  const rng = createRng(seed);
  const gaps = planDropouts(x.length, spec, rng, sampleRate);
  if (gaps.length === 0) return x;
  const out = Float32Array.from(x);
  const grain = Math.round(STUTTER_GRAIN_SEC * sampleRate);
  const grainFade = Math.max(1, Math.round(STUTTER_FADE_SEC * sampleRate));
  for (const { start, end } of gaps) {
    const length = end - start;
    const fadeLength = Math.min(Math.round(DROPOUT_FADE_SEC * sampleRate), length >> 1);
    for (let i = start; i < end; i++) {
      const intoGap = i - start;
      const untilEnd = end - 1 - i;
      let gain = 0;
      if (intoGap < fadeLength) gain = 0.5 + 0.5 * Math.cos((Math.PI * (intoGap + 0.5)) / fadeLength);
      else if (untilEnd < fadeLength) gain = 0.5 + 0.5 * Math.cos((Math.PI * (untilEnd + 0.5)) / fadeLength);
      out[i] = x[i] * (untilEnd < fadeLength || intoGap < fadeLength ? gain : 0);
    }
    if (!spec.stutter || start < grain) continue;
    const repeats = randInt(rng, 2, 4);
    const limitAt = end - fadeLength;
    for (let r = 0; r < repeats; r++) {
      const from = start + r * (grain - grainFade);
      const gain = STUTTER_GAINS[r] ?? 0.2;
      for (let k = 0; k < grain && from + k < limitAt; k++) {
        const edge = Math.min(k, grain - 1 - k, limitAt - 1 - (from + k));
        const window = edge >= grainFade ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * (edge + 0.5)) / grainFade);
        out[from + k] += x[start - grain + k] * gain * window;
      }
    }
  }
  return out;
}

/**
 * Makes a signal sound like it came down an imperfect phone line: compression, saturation, an optional
 * narrowband codec, the transmission band, then seeded dropouts (optionally with a repeated-packet stutter)
 * and constant hiss. The output has the input's length and, apart from the hiss and the dropouts, its RMS.
 */
export function applyPhoneLine(x: Pcm, spec: PhoneLineSpec, seed: number, sampleRate = SAMPLE_RATE): Pcm {
  const src = finiteSamples(x);
  const n = src.length;
  const [edgeA, edgeB] = spec.bandHz;
  const lowHz = clamp(Math.min(requireFinite(edgeA, "bandHz[0]"), requireFinite(edgeB, "bandHz[1]")), 20, sampleRate * 0.2);
  const highHz = clamp(Math.max(edgeA, edgeB), lowHz * 1.2, sampleRate * 0.46);
  const hissLevel = Math.max(0, requireFinite(spec.hiss, "hiss"));

  let y: Pcm = new Float32Array(n);
  const inputRms = rms(src);
  if (inputRms > 0) {
    y = Biquad.highpass(lowHz * 0.5, DEFAULT_Q, sampleRate).run(src);
    y = compress(y, 2 + 6 * clamp(requireFinite(spec.compression, "compression"), 0, 1), sampleRate);
    y = saturate(y, clamp(requireFinite(spec.saturation, "saturation"), 0, 1));
    if (spec.codecRate) y = codec(y, spec.codecRate, sampleRate);
    y = bandLimit(y, lowHz, highHz, sampleRate);
    const level = rms(y);
    if (level > 0) {
      const gain = Math.min(inputRms / level, dbToGain(MAX_MAKEUP_DB));
      y = Float32Array.from(y, (v) => v * gain);
    }
  }
  y = applyDropouts(y, spec, deriveSeed(seed, 0x646f), sampleRate);

  if (hissLevel > 0 && n > 0) {
    const noise = whiteNoise(n, createRng(deriveSeed(seed, 0x6869)));
    const shaped = cascade(
      [...butterworth("highpass", lowHz, 4, sampleRate), ...butterworth("lowpass", highHz, 8, sampleRate)], noise
    );
    const hiss = normalizeRms(shaped, hissLevel);
    for (let i = 0; i < n; i++) y[i] += hiss[i];
  }
  return peak(y) > 0.98 ? limit(y, 0.98, sampleRate) : y;
}
