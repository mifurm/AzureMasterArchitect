import { useLayoutEffect, useRef, useState } from "react";

/**
 * Whether a scrolling element has more content out of sight above or below, so the edge can fade where that is so.
 * The attributes go on the scroller; the fade itself is drawn by CSS (`[data-fade-bottom="true"]::after`).
 */
export function useScrollFade<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const top = element.scrollTop > 1;
      const bottom = element.scrollTop + element.clientHeight < element.scrollHeight - 1;
      setEdges(previous => (previous.top === top && previous.bottom === bottom ? previous : { top, bottom }));
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    resize?.observe(element);
    // New rows, or rows that grow, change how much there is to scroll without changing the size of the scroller.
    const content = new MutationObserver(update);
    content.observe(element, { childList: true, subtree: true, characterData: true });
    return () => {
      element.removeEventListener("scroll", update);
      resize?.disconnect();
      content.disconnect();
    };
  }, []);

  return { ref, fade: { "data-fade-top": edges.top, "data-fade-bottom": edges.bottom } as const };
}
