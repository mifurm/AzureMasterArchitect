import type { Proportion } from "../../../shared/ministry/agents/stats";

/** "98%" */
export const formatPercent = (value: number): string => `${Math.round(value * 100)}%`;

/** "100% (48/48)" */
export const formatCount = (proportion: Proportion): string =>
  `${formatPercent(proportion.value)} (${proportion.successes}/${proportion.total})`;

/** "93–100%": the Wilson 95% interval. Small values get one decimal ("0–0.4%"), otherwise a tiny interval would read "0–0%". */
export const formatInterval = (proportion: Proportion): string => {
  const precise = proportion.high < 0.05;
  const text = (value: number) => (precise ? (value * 100).toFixed(1) : String(Math.round(value * 100)));
  return `${text(proportion.low)}–${text(proportion.high)}%`;
};

/** "1.2 s" or "0.26 ms" or "420 ms" */
export const formatMs = (ms: number): string => {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)} s`;
  if (ms >= 100) return `${Math.round(ms)} ms`;
  if (ms >= 10) return `${ms.toFixed(1)} ms`;
  return `${ms.toFixed(2)} ms`;
};

/** Initial bearing in degrees (0 = north, clockwise) from a to b. */
export const bearingDegrees = (a: readonly [number, number], b: readonly [number, number]): number => {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const phi1 = toRadians(a[0]);
  const phi2 = toRadians(b[0]);
  const dLambda = toRadians(b[1] - a[1]);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
};
