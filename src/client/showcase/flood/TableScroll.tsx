import type { ReactNode } from "react";

/** A table that may be wider than the screen scrolls inside this region. The region takes focus, so a keyboard can scroll it too. */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return <div className="fl-table-wrap" role="region" aria-label={label} tabIndex={0}>{children}</div>;
}
