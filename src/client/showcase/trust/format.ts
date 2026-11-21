import type { Proportion } from "../../../shared/ministry/trust/scoring";

export const formatPercent = (value: number): string => `${Math.round(value * 100)}%`;

/** "21–94%" for a proportion's Wilson interval, or an empty string when there is nothing to count. */
export const formatInterval = (p: Proportion): string =>
  p.low === null || p.high === null ? "" : `${formatPercent(p.low)}–${formatPercent(p.high)}`;

/** "7.4 s" below ten seconds, "42 s" above, "1:05" from a minute up. */
export const formatDuration = (ms: number): string => {
  const seconds = ms / 1000;
  if (seconds < 10) return `${seconds.toFixed(1)} s`;
  if (seconds < 60) return `${Math.round(seconds)} s`;
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
};

/** m:ss for the running timer. */
export const formatTimer = (ms: number): string => {
  const whole = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "2027-12-02" to "2 Dec 2027", without depending on the browser's locale. */
export const formatIsoDate = (iso: string): string => {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day} ${monthNames[month - 1]} ${year}`;
};
