import { useLetterKeys } from "../letterKeys";

/** A single-letter shortcut hint: drawn only while letter shortcuts are on, so the screen never advertises a key that does nothing. */
export function LetterKbd({ children }: { children: string }) {
  const [on] = useLetterKeys();
  return on ? <kbd className="op-kbd">{children}</kbd> : null;
}

/** The `aria-keyshortcuts` value for a single-letter shortcut, absent while letter shortcuts are off. */
export function useLetterShortcut(letter: string): string | undefined {
  const [on] = useLetterKeys();
  return on ? letter : undefined;
}
