import { formatDuration } from "../shift/model";
import { useNow } from "../shift/ShiftProvider";

/** Time since `since`, ticking once a second, or fixed at `until` when the thing has ended. */
export function Elapsed({ since, until, className }: { since: number; until?: number; className?: string }) {
  const now = useNow();
  return <span className={className}>{formatDuration((until ?? now) - since)}</span>;
}

/** Whole seconds since a moment, for tone decisions such as "waiting too long". */
export function useElapsedSeconds(since: number | undefined): number {
  const now = useNow();
  return since === undefined ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}

/** Clock time in the centre's zone, e.g. 20:33:41, for audit rows and wall-clock labels. */
export const formatTimeOfDay = (value: string | number, locale: string): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).format(new Date(value));

export const formatShortTime = (value: string | number, locale: string): string =>
  new Intl.DateTimeFormat(locale, { timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));

/** Day, month and time in the centre's zone, for lists that span more than one day. */
export const formatDateTime = (value: string | number, locale: string): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(new Date(value));

/** Seconds as mm:ss for transcript offsets (the script's own clock), not wall time. */
export const formatOffset = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
};
