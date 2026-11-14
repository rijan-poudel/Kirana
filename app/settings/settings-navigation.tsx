"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { pillControl } from "@/lib/pill-styles";

export function SettingsNavigation({ items, selected, label }: {
  items: { id: string; label: string }[];
  selected: string;
  label: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft = Math.max(0, active.offsetLeft - (nav.clientWidth - active.clientWidth) / 2);
    }
  }, [selected, label]);
  return (
    <nav ref={ref} aria-label={label} className="relative mb-6 flex max-w-full gap-2 overflow-x-auto pb-1 sm:flex-wrap">
      {items.map((item) => <Link key={item.id} href={item.id === "backups" ? "/settings" : `/settings?section=${item.id}`}
        prefetch={false} aria-current={selected === item.id ? "page" : undefined}
        className={`${pillControl} inline-flex items-center whitespace-nowrap border-border text-ink-muted hover:bg-surface-muted aria-[current=page]:border-brand aria-[current=page]:bg-brand aria-[current=page]:text-brand-foreground`}>
        {item.label}
      </Link>)}
    </nav>
  );
}
