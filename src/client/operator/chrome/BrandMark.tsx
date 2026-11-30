import { useId } from "react";

/** The Northstar mark: a hexagon in the accent-to-cyan gradient with a four-pointed star cut out of it. */
export function BrandMark({ size = 28 }: { size?: number }) {
  const gradient = useId();
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--accent)" }} />
          <stop offset="1" style={{ stopColor: "var(--cyan)" }} />
        </linearGradient>
      </defs>
      <path d="M16 2.2l12 6.9v13.8L16 29.8 4 22.9V9.1z" fill={`url(#${gradient})`} />
      <path d="M16 7.6l2 6.4 6.4 2-6.4 2-2 6.4-2-6.4-6.4-2 6.4-2z" style={{ fill: "var(--chrome)" }} />
    </svg>
  );
}
