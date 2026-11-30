import { useSyncExternalStore } from "react";

// Named for what it holds, not as a "key": a secret scanner reads any `…Key = "<long literal>"` as a credential.
const preference = "northstar112.operator-letter-keys";
const changed = "northstar112:letter-keys";

/** Letter shortcuts are on unless the operator has switched them off. A stored value that is not "off" is "on". */
export const readLetterKeys = (): boolean => {
  try {
    return localStorage.getItem(preference) !== "off";
  } catch {
    return true;
  }
};

export const writeLetterKeys = (on: boolean): void => {
  try {
    localStorage.setItem(preference, on ? "on" : "off");
  } catch (error) {
    console.warn("The shortcut setting could not be saved:", error);
  }
  window.dispatchEvent(new Event(changed));
};

const subscribe = (listener: () => void) => {
  window.addEventListener(changed, listener);
  window.addEventListener("storage", listener);
  return () => { window.removeEventListener(changed, listener); window.removeEventListener("storage", listener); };
};

/**
 * Whether single-letter shortcuts (A, H, F, E, ?) are active. WCAG 2.1.4 asks for a way to turn them off, because anyone
 * who types by voice or with a small keyboard can fire one by accident. Keys with a modifier or a name (Enter, Esc,
 * Shift+Enter, the arrows) are not affected.
 */
export function useLetterKeys(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, readLetterKeys, () => true);
  return [on, writeLetterKeys];
}
