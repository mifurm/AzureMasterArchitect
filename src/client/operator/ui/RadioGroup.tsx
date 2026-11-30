import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from "react";

/**
 * Arrow keys inside a radio group move to the neighbouring radio and choose it, the way native radios behave, and
 * Home and End go to the ends. Only the checked radio is in the tab order (see `Radio`), so Tab passes the group once.
 */
export const radioKeys = (event: KeyboardEvent<HTMLElement>) => {
  if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
  const index = radios.indexOf(document.activeElement as HTMLElement);
  if (index < 0) return;
  const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
  const next = event.key === "Home" ? radios[0] : event.key === "End" ? radios[radios.length - 1]
    : radios[(index + (forward ? 1 : -1) + radios.length) % radios.length];
  event.preventDefault();
  next.focus();
  next.click();
};

export function RadioGroup({ label, className = "op-seg", children }: { label: string; className?: string; children: ReactNode }) {
  return <div className={className} role="radiogroup" aria-label={label} onKeyDown={radioKeys}>{children}</div>;
}

type RadioProps = {
  checked: boolean;
  onSelect(): void;
  /** The radio Tab reaches while none is checked yet, so a group with no choice made is still reachable by keyboard. */
  entry?: boolean;
  children: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "role" | "type" | "aria-checked" | "tabIndex">;

export function Radio({ checked, onSelect, entry, children, ...rest }: RadioProps) {
  return <button type="button" role="radio" aria-checked={checked} tabIndex={checked || entry ? 0 : -1} onClick={onSelect} {...rest}>{children}</button>;
}
