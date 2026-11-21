"use client";

import { useEffect, useRef } from 'react';

/** Use a non-passive listener so Shift+wheel never also scrolls the page. */
export function useHorizontalWheel(active = true) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !active) return;
    function wheel(event: WheelEvent) {
      if (!element || !event.shiftKey || element.scrollWidth <= element.clientWidth) return;
      event.preventDefault();
      element.scrollLeft += event.deltaX || event.deltaY;
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [active]);
  return ref;
}
