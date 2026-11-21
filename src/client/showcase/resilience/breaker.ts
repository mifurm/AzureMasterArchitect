import type { DependencyState } from "../../../shared/ministry/resilience/contract";

export type BreakerTone = "closed" | "open" | "probe" | "half-open" | "unknown";

/** Milliseconds of cooldown left, counting down from the moment the snapshot arrived. Null unless the circuit is open. */
export const remainingCooldownMs = (dependency: DependencyState | undefined, now: number, receivedAt: number): number | null => {
  const reported = dependency?.breaker.cooldownRemainingMs;
  return reported === null || reported === undefined ? null : Math.max(0, reported - Math.max(0, now - receivedAt));
};

/** An open circuit whose cooldown has elapsed is waiting for the next call, which will be the half-open probe. */
export const breakerTone = (dependency: DependencyState | undefined, remainingMs: number | null): BreakerTone => {
  if (!dependency) return "unknown";
  const { state } = dependency.breaker;
  if (state === "open") return remainingMs !== null && remainingMs <= 0 ? "probe" : "open";
  return state;
};

export const breakerText = (tone: BreakerTone, remainingMs: number | null): string => {
  if (tone === "open") return remainingMs === null ? "open" : `open, probe in ${(remainingMs / 1000).toFixed(1)} s`;
  if (tone === "probe") return "half-open, probe on next call";
  return tone === "unknown" ? "no data" : tone;
};
