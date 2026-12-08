import { SAMPLE_RATE, type Pcm } from "./types.js";

export const DEFAULT_Q = Math.SQRT1_2;

const checkedDesign = (hz: number, q: number, sampleRate: number) => {
  if (!Number.isFinite(hz) || hz <= 0) throw new RangeError(`Filter frequency must be positive, got ${hz}`);
  if (!Number.isFinite(q) || q <= 0) throw new RangeError(`Filter Q must be positive, got ${q}`);
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new RangeError(`Sample rate must be positive, got ${sampleRate}`);
  const w0 = (2 * Math.PI * Math.min(hz, sampleRate * 0.49)) / sampleRate;
  return { cos: Math.cos(w0), alpha: Math.sin(w0) / (2 * Math.max(q, 0.05)) };
};

/** RBJ cookbook biquad in transposed direct form II. */
export class Biquad {
  private z1 = 0;
  private z2 = 0;

  constructor(
    private readonly b0: number,
    private readonly b1: number,
    private readonly b2: number,
    private readonly a1: number,
    private readonly a2: number
  ) {}

  static lowpass(hz: number, q = DEFAULT_Q, sampleRate = SAMPLE_RATE): Biquad {
    const { cos, alpha } = checkedDesign(hz, q, sampleRate);
    const a0 = 1 + alpha;
    return new Biquad((1 - cos) / 2 / a0, (1 - cos) / a0, (1 - cos) / 2 / a0, (-2 * cos) / a0, (1 - alpha) / a0);
  }

  static highpass(hz: number, q = DEFAULT_Q, sampleRate = SAMPLE_RATE): Biquad {
    const { cos, alpha } = checkedDesign(hz, q, sampleRate);
    const a0 = 1 + alpha;
    return new Biquad((1 + cos) / 2 / a0, -(1 + cos) / a0, (1 + cos) / 2 / a0, (-2 * cos) / a0, (1 - alpha) / a0);
  }

  /** Band-pass with 0 dB gain at the centre frequency. */
  static bandpass(hz: number, q = DEFAULT_Q, sampleRate = SAMPLE_RATE): Biquad {
    const { cos, alpha } = checkedDesign(hz, q, sampleRate);
    const a0 = 1 + alpha;
    return new Biquad(alpha / a0, 0, -alpha / a0, (-2 * cos) / a0, (1 - alpha) / a0);
  }

  static peaking(hz: number, q: number, gainDb: number, sampleRate = SAMPLE_RATE): Biquad {
    const { cos, alpha } = checkedDesign(hz, q, sampleRate);
    const amp = Math.pow(10, gainDb / 40);
    const a0 = 1 + alpha / amp;
    return new Biquad(
      (1 + alpha * amp) / a0, (-2 * cos) / a0, (1 - alpha * amp) / a0, (-2 * cos) / a0, (1 - alpha / amp) / a0
    );
  }

  process(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }

  reset(): void {
    this.z1 = 0;
    this.z2 = 0;
  }

  /** Filters a copy of x, keeping the filter state running. */
  run(x: Pcm): Pcm {
    const out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      out[i] = this.process(v - v === 0 ? v : 0);
    }
    return out;
  }
}

/** Even-order Butterworth as a cascade of RBJ sections (order 4 gives two biquads). */
export function butterworth(type: "lowpass" | "highpass", hz: number, order: number, sampleRate = SAMPLE_RATE): Biquad[] {
  const sections = Math.max(1, Math.round(order / 2));
  const filters: Biquad[] = [];
  for (let k = 1; k <= sections; k++) {
    const q = 1 / (2 * Math.cos(((2 * k - 1) * Math.PI) / (4 * sections)));
    filters.push(type === "lowpass" ? Biquad.lowpass(hz, q, sampleRate) : Biquad.highpass(hz, q, sampleRate));
  }
  return filters;
}

/** Runs every sample through all sections in turn; the sections keep their state. */
export function cascade(filters: readonly Biquad[], x: Pcm): Pcm {
  const out = new Float32Array(x.length);
  const count = filters.length;
  for (let i = 0; i < x.length; i++) {
    const input = x[i];
    let v = input - input === 0 ? input : 0;
    for (let f = 0; f < count; f++) v = filters[f].process(v);
    out[i] = v;
  }
  return out;
}

export function lowpass(x: Pcm, hz: number, q = DEFAULT_Q, sampleRate = SAMPLE_RATE): Pcm {
  return Biquad.lowpass(hz, q, sampleRate).run(x);
}

export function highpass(x: Pcm, hz: number, q = DEFAULT_Q, sampleRate = SAMPLE_RATE): Pcm {
  return Biquad.highpass(hz, q, sampleRate).run(x);
}

export function bandpass(x: Pcm, hz: number, q = DEFAULT_Q, sampleRate = SAMPLE_RATE): Pcm {
  return Biquad.bandpass(hz, q, sampleRate).run(x);
}

/**
 * Zero-delay-feedback state-variable filter. It stays stable while the cutoff moves,
 * which the biquads above do not promise, so the swept sounds use it.
 */
export class Svf {
  lp = 0;
  /** Band-pass scaled to unity gain at the centre frequency. */
  bp = 0;
  hp = 0;
  private ic1 = 0;
  private ic2 = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private k = 1;

  constructor(private readonly sampleRate: number = SAMPLE_RATE) {
    this.tune(1000, DEFAULT_Q);
  }

  tune(hz: number, q: number): void {
    const g = Math.tan((Math.PI * Math.min(Math.max(hz, 5), this.sampleRate * 0.45)) / this.sampleRate);
    this.k = 1 / Math.max(q, 0.05);
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  tick(x: number): void {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2;
    this.bp = this.k * v1;
    this.hp = x - this.k * v1 - v2;
  }

  reset(): void {
    this.ic1 = 0;
    this.ic2 = 0;
    this.lp = 0;
    this.bp = 0;
    this.hp = 0;
  }
}
