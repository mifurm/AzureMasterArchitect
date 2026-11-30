import { useLayoutEffect, useRef, useState } from "react";
import { frameFor } from "./geometry";

const fallbackSize = { w: 420, h: 252 };

/** The pixel size of an SVG element, kept current as the window or the neighbouring panels change it. */
export function useFrame() {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState(fallbackSize);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const box = element.getBoundingClientRect();
      if (box.width < 80 || box.height < 80) return;
      const next = { w: Math.round(box.width), h: Math.round(box.height) };
      setSize(previous => (previous.w === next.w && previous.h === next.h ? previous : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, frame: frameFor(size.w, size.h) };
}
