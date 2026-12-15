import type { GroupStats } from "./engine.js";

/** A part of a whole, or 0 when there is no whole. */
export const share = (part: number, whole: number): number => (whole === 0 ? 0 : part / whole);

/** Callers of a group who never got a person: hung up on their last try, still waiting at the end, or released by mistake. */
export const lost = (group: GroupStats): number => group.gaveUp + group.stillWaiting + group.releasedWrongly;

/** The middle of the values (the mean of the two in the middle when there is an even number of them), or null when there are none. */
export const median = (values: readonly number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The typical value of something that happens in some of the days: its median over the days it happened, and null unless it happened in at least half of them. */
export const typicalDay = (seen: readonly number[], days: number): number | null => (seen.length * 2 >= days ? median(seen) : null);

/** The first of the times at or after `from`, or null: what happened before the flood is not a step of the response to it. */
export const firstAtOrAfter = (times: readonly number[], from: number): number | null => {
  const later = times.filter((at) => at >= from);
  return later.length ? Math.min(...later) : null;
};

/** The index of the day with the middle value (the lower of the two in the middle when there is an even number of days). */
export const middleDay = (values: readonly number[]): number => [...values.keys()].sort((a, b) => values[a] - values[b])[(values.length - 1) >> 1];
