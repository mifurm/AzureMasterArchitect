import { Biquad, DEFAULT_Q } from "./biquad.js";
import { clamp, finiteSamples, requireFinite } from "./levels.js";
import { SAMPLE_RATE, type DistanceSpec, type Pcm } from "./types.js";

export const DISTANCE_TAIL_SEC = 0.6;

const COMB_MS = [29.7, 37.1, 41.1, 43.7];
const ALLPASS_MS = [5, 1.7];
const ALLPASS_FEEDBACK = 0.7;
const REVERB_SEC = 0.42;
const DAMPING = 0.3;

class Comb {
  private readonly buffer: Float64Array;
  private index = 0;
  private damped = 0;
  readonly feedback: number;

  constructor(ms: number, sampleRate: number) {
    this.buffer = new Float64Array(Math.max(1, Math.round((ms * sampleRate) / 1000)));
    this.feedback = Math.pow(10, (-3 * (ms / 1000)) / REVERB_SEC);
  }

  process(x: number): number {
    const out = this.buffer[this.index];
    this.damped = out * (1 - DAMPING) + this.damped * DAMPING;
    this.buffer[this.index] = x + this.damped * this.feedback;
    this.index = (this.index + 1) % this.buffer.length;
    return out;
  }
}

class Allpass {
  private readonly buffer: Float64Array;
  private index = 0;

  constructor(ms: number, sampleRate: number) {
    this.buffer = new Float64Array(Math.max(1, Math.round((ms * sampleRate) / 1000)));
  }

  process(x: number): number {
    const delayed = this.buffer[this.index];
    const w = x + ALLPASS_FEEDBACK * delayed;
    this.buffer[this.index] = w;
    this.index = (this.index + 1) % this.buffer.length;
    return delayed - ALLPASS_FEEDBACK * w;
  }
}

/**
 * Pushes a source away: two cascaded low-passes, a gain, and a Schroeder reverb (4 combs, 2 all-passes)
 * crossfaded in at reverb * 0.35. The result is DISTANCE_TAIL_SEC longer than the input so the tail is not cut.
 */
export function applyDistance(x: Pcm, spec: DistanceSpec, sampleRate = SAMPLE_RATE): Pcm {
  const src = finiteSamples(x);
  const gain = Math.max(0, requireFinite(spec.gain, "gain"));
  const mix = clamp(requireFinite(spec.reverb, "reverb"), 0, 1) * 0.35;
  const total = src.length + Math.round(DISTANCE_TAIL_SEC * sampleRate);
  const out = new Float32Array(total);

  const lowFirst = Biquad.lowpass(spec.lowpassHz, DEFAULT_Q, sampleRate);
  const lowSecond = Biquad.lowpass(spec.lowpassHz, DEFAULT_Q, sampleRate);
  const combs = COMB_MS.map((ms) => new Comb(ms, sampleRate));
  const allpasses = ALLPASS_MS.map((ms) => new Allpass(ms, sampleRate));
  // Brings the wet path to the same power as its input for broadband material.
  const wetScale = 1 / Math.sqrt(combs.reduce((sum, comb) => sum + 1 / (1 - comb.feedback * comb.feedback), 0));

  for (let i = 0; i < total; i++) {
    const dry = lowSecond.process(lowFirst.process(i < src.length ? src[i] : 0)) * gain;
    let wet = 0;
    for (let c = 0; c < combs.length; c++) wet += combs[c].process(dry);
    wet *= wetScale;
    for (let a = 0; a < allpasses.length; a++) wet = allpasses[a].process(wet);
    out[i] = dry * (1 - mix) + wet * mix;
  }
  return out;
}
