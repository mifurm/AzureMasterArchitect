import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../../i18n";

/**
 * A table that may be wider than the screen scrolls inside this region. While it does scroll, the region takes focus, so a
 * keyboard can scroll it too, and a line under it says so. While nothing is out of sight it is neither a region nor a stop for
 * the keyboard: a stop that does nothing is a defect. One condition decides all three.
 */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  const { tr } = useI18n();
  const region = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = region.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const measure = () => setScrolls(element.scrollWidth > element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div ref={region} className="fl-table-wrap" {...(scrolls ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}>{children}</div>
      {scrolls && <p className="fl-scroll-hint">{tr("Scroll sideways to see every column.")}</p>}
    </>
  );
}
