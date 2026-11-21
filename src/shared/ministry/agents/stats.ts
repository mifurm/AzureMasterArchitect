import { wilsonInterval } from "../core/rng.js";

/** A measured proportion with its Wilson 95% interval. */
export interface Proportion {
  successes: number;
  total: number;
  value: number;
  low: number;
  high: number;
}

export const proportion = (successes: number, total: number): Proportion => ({ successes, total, ...wilsonInterval(successes, total) });
