/**
 * Puts the keyboard on a control once the screen has settled, for the moments the control the operator was on has gone
 * (a dialog closed, a button was replaced by its result). Two frames: one for the state change, one for its render.
 * The element is looked up when the time comes, so a screen that no longer has it simply leaves focus where it is.
 */
const find = (query: string) => document.querySelector<HTMLElement>(`${query}:not(:disabled):not([aria-disabled="true"])`);

export const focusSoon = (selector: string, fallback?: string): void => {
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
    (find(selector) ?? (fallback ? find(fallback) : null))?.focus();
  }));
};

/** Whether the keyboard has been left with nothing: focus is on the page itself, or on a control that has just been disabled. */
export const keyboardIsLost = (): boolean => {
  const active = document.activeElement;
  return !active || active === document.body || (active instanceof HTMLButtonElement && active.disabled);
};

/**
 * Like focusSoon, but only when the keyboard has been left with nothing. It never takes focus the operator has put somewhere
 * else, so it is safe to ask for after an action whose control disables or removes itself when it has done its work.
 */
export const rescueFocus = (selector: string, fallback?: string): void => {
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
    if (keyboardIsLost()) (find(selector) ?? (fallback ? find(fallback) : null))?.focus();
  }));
};

/** Asks the workstation to bring the decision forward: on a narrow window it is one of three panes and may be out of sight. */
export const showDecisionEvent = "northstar112:show-decision";
