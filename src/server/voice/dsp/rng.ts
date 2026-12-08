export type Rng = () => number;

const toUint32 = (value: number): number => (Number.isFinite(value) ? Math.floor(value) >>> 0 : 0);

/** mulberry32: returns floats in [0, 1). */
export function createRng(seed: number): Rng {
  let state = toUint32(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Independent seed for a sub-stream, so adding one layer never reshuffles the others. */
export function deriveSeed(seed: number, ...salts: number[]): number {
  let h = (toUint32(seed) ^ 0x9e3779b9) >>> 0;
  for (const salt of salts) {
    h = Math.imul(h ^ toUint32(salt), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

export const uniform = (rng: Rng, lo: number, hi: number): number => lo + (hi - lo) * rng();

/** Inclusive on both ends. */
export const randInt = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));

export const gaussian = (rng: Rng): number =>
  Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

export const exponential = (rng: Rng, mean: number): number => -mean * Math.log(1 - rng());

/** Log-uniform draw, natural for frequencies. */
export const logUniform = (rng: Rng, lo: number, hi: number): number => lo * Math.pow(hi / lo, rng());
