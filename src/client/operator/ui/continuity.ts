import { useEffect } from "react";
import { keyboardIsLost } from "./focus";

const typesText = (element: Element): boolean =>
  element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement ||
  (element instanceof HTMLInputElement && !["button", "checkbox", "radio", "submit", "reset", "range"].includes(element.type)) ||
  (element instanceof HTMLElement && element.isContentEditable);

/**
 * A control the keyboard has just used can go away with its own result: a button that disables itself once it has done its
 * work, a list that a detail pane replaces. The browser then leaves focus on the page, and a screen reader says nothing.
 *
 * For a few seconds after Enter or Space on a control this watches for that and hands focus to the control's successor
 * (a selector in `data-focus-next`, on the control or an ancestor) or, failing that, to the main region. It is a net under
 * the explicit hand-offs, which know better where to go: focus that is anywhere else is never touched.
 */
export function useKeyboardContinuity(): void {
  useEffect(() => {
    let timer: number | undefined;
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.key !== "Enter" && event.key !== " ") || event.repeat) return;
      const origin = document.activeElement;
      if (!(origin instanceof HTMLElement) || origin === document.body || typesText(origin) || !origin.closest(".op-app")) return;
      stop();
      const successor = origin.closest<HTMLElement>("[data-focus-next]")?.dataset.focusNext;
      let ticks = 0;
      timer = window.setInterval(() => {
        ticks += 1;
        // A dialog that opened has the keyboard (and its own net), and the watch is short: the action either happened or it did not.
        if (ticks > 40 || document.querySelector('[role="dialog"][aria-modal="true"]')) return stop();
        const active = document.activeElement;
        const gone = active === origin && (!origin.isConnected || origin.matches(":disabled"));
        if (!keyboardIsLost() && !gone) {
          if (active !== origin) stop();
          return;
        }
        const target = (successor ? document.querySelector<HTMLElement>(`${successor}:not(:disabled)`) : null) ?? document.getElementById("op-main");
        if (target) {
          target.focus();
          stop();
        }
      }, 100);
    };
    // Capture: the key is seen before anything it triggers has run.
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      stop();
    };
  }, []);
}
