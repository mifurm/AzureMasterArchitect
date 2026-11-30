import { useSyncExternalStore } from "react";
import type { Page } from "./chrome/NavRail";

let waiting = 0;
let page: Page = "workstation";
const listeners = new Set<() => void>();

/** How many calls are waiting to be answered, for the browser tab: a call that arrives while another window is in front is not missed. */
export const setWaitingBadge = (count: number): void => {
  if (count === waiting) return;
  waiting = count;
  listeners.forEach(listener => listener());
};

/** Which page of the workstation is open, so the tab title says where the operator is. */
export const setActivePage = (next: Page): void => {
  if (next === page) return;
  page = next;
  listeners.forEach(listener => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useWaitingBadge = (): number => useSyncExternalStore(subscribe, () => waiting, () => 0);
export const useActivePage = (): Page => useSyncExternalStore(subscribe, () => page, () => "workstation");
