import { useEffect, useRef } from "react";
import { readLetterKeys } from "./letterKeys";

export interface Hotkey {
  /** `event.key`, compared without regard to case: "a", "Enter", "?", "Escape". */
  key: string;
  /** Needs Shift held. A single character key without this must be pressed without Shift. */
  shift?: boolean;
  /** Needs Ctrl (Windows, Linux) or Command (Mac). */
  mod?: boolean;
  /** Skip the shortcut while this is false, for example while the action is not available. */
  when?: boolean;
  /** Also fire while a text field has focus. Only for keys that cannot be typed, like Escape or Ctrl+K. */
  inText?: boolean;
  /** Return false to leave the key alone: it is not prevented, and later shortcuts for the same key are tried. */
  handler(event: KeyboardEvent): void | false;
}

const isTextTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) return !["button", "checkbox", "radio", "submit", "reset", "range"].includes(target.type);
  return false;
};

const matches = (event: KeyboardEvent, hotkey: Hotkey): boolean => {
  if (event.altKey || event.isComposing) return false;
  if ((event.ctrlKey || event.metaKey) !== !!hotkey.mod) return false;
  // Printable keys carry their own shift state (a "?" is a shifted "/"), so only letters and named keys need it checked.
  const named = hotkey.key.length > 1 || /[a-z0-9]/i.test(hotkey.key);
  if (named && event.shiftKey !== !!hotkey.shift) return false;
  return event.key.toLowerCase() === hotkey.key.toLowerCase();
};

/** Registers keyboard shortcuts for as long as the component is mounted. Single keys never fire while typing. */
export function useHotkeys(hotkeys: Hotkey[]) {
  const current = useRef(hotkeys);
  current.current = hotkeys;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      // A dialog owns the keyboard while it is open: shortcuts behind it must not answer a call or alert a unit.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const typing = isTextTarget(event.target);
      for (const hotkey of current.current) {
        if (hotkey.when === false || (typing && !hotkey.inText) || !matches(event, hotkey)) continue;
        // A single character is a shortcut the operator may have switched off (WCAG 2.1.4).
        if (hotkey.key.length === 1 && !hotkey.mod && !readLetterKeys()) continue;
        // A handler that leaves the key alone returns false, and the browser does what it does for the focused control.
        if (hotkey.handler(event) === false) continue;
        event.preventDefault();
        return;
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}
