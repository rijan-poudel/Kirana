"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useHorizontalWheel } from "@/hooks/use-horizontal-wheel";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/components/language";

/** Keep strip controls stationary; scroll only their contents. */
export function HorizontalScroll({ children }: { children: ReactNode }) {
  const ref = useHorizontalWheel();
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
    <button type="button" disabled={bounds.start} aria-label={t("Previous categories", "अघिल्ला वर्गहरू")} onClick={() => move(-1)} className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-surface text-ink hover:bg-brand-soft disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-ring"><ChevronLeft size={16} /></button>
    <div ref={ref} className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">{children}</div>
    <button type="button" disabled={bounds.end} aria-label={t("Next categories", "अर्का वर्गहरू")} onClick={() => move(1)} className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-surface text-ink hover:bg-brand-soft disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-ring"><ChevronRight size={16} /></button>
  </div>;
}
