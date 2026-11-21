import type { Interval } from "../../../shared/ministry/truth/benchmark";

export const percent = (value: number, digits = 0): string => `${(value * 100).toFixed(digits)}%`;

/** "62–79%" for a 95% interval. */
export const percentRange = (interval: Interval, digits = 0): string =>
  `${(interval.low * 100).toFixed(digits)}–${(interval.high * 100).toFixed(digits)}%`;

/** A value with its interval: "71% (62–79%)". */
export const percentWithRange = (interval: Interval, digits = 0): string =>
  `${percent(interval.value, digits)} (${percentRange(interval, digits)})`;

/** Two durations in one shared unit: "4.7 / 12.0 µs". */
export const formatDurationPair = (first: number, second: number): string => {
  if (!Number.isFinite(first) || !Number.isFinite(second)) return "n/a";
  return Math.max(first, second) < 1
    ? `${(first * 1000).toFixed(1)} / ${(second * 1000).toFixed(1)} µs`
    : `${first.toFixed(2)} / ${second.toFixed(2)} ms`;
};

export const euro = (value: number): string => `€${value.toFixed(3)}`;

export const times = (value: number): string => `${value.toFixed(2)}×`;
