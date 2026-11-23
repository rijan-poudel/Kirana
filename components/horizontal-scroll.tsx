"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useHorizontalWheel } from "@/hooks/use-horizontal-wheel";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/components/language";
import { Button } from "@/components/ui/button";

/** Keep strip controls stationary; scroll only their contents. */
export function HorizontalScroll({ children }: { children: ReactNode }) {
  const ref = useHorizontalWheel();
  const stripId = useId();
  const { t } = useLanguage();
  const [bounds, setBounds] = useState({ start: true, end: false });
  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    const update = () => {
      const next = { start: strip.scrollLeft <= 1, end: strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1 };
      setBounds(current => current.start === next.start && current.end === next.end ? current : next);
    };
    update();
    strip.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(strip);
    for (const child of strip.children) observer.observe(child);
    return () => { strip.removeEventListener('scroll', update); observer.disconnect(); };
  }, [children, ref]);
  function move(direction: number) {
    const strip = ref.current;
    if (strip) strip.scrollBy({ left: direction * strip.clientWidth * 0.75, behavior: 'auto' });
  }
  return <div className="flex min-w-0 items-center gap-1">
    <Button type="button" variant="outline" size="icon" disabled={bounds.start} aria-controls={stripId} aria-label={t("Previous categories", "अघिल्ला वर्गहरू")} onClick={() => move(-1)}>
      <ChevronLeft aria-hidden="true" />
    </Button>
    <div id={stripId} ref={ref} className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-0.5 py-1">{children}</div>
    <Button type="button" variant="outline" size="icon" disabled={bounds.end} aria-controls={stripId} aria-label={t("Next categories", "अर्का वर्गहरू")} onClick={() => move(1)}>
      <ChevronRight aria-hidden="true" />
    </Button>
  </div>;
}
