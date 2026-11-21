"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { pillControl, pillTrack } from "@/lib/pill-styles";
import { NativeSelect } from "@/components/ui/native-select";

function sectionHref(id: string) {
  return id === "backups" ? "/settings" : `/settings?section=${id}`;
}

export function SettingsNavigation({ items, selected, label }: {
  items: { id: string; label: string }[];
  selected: string;
  label: string;
}) {
  const router = useRouter();
  return (
    <nav aria-label={label} className="mb-5">
      <NativeSelect aria-label={label} value={selected} onChange={(event) => router.push(sectionHref(event.target.value))}
        className="min-h-11 w-full rounded-lg border border-control-border bg-surface px-3 text-sm font-medium sm:hidden">
        {items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </NativeSelect>
      <div className={cn("hidden max-w-full flex-wrap items-center sm:inline-flex", pillTrack)}>
        {items.map((item) => <Link key={item.id} href={sectionHref(item.id)} prefetch={false}
          aria-current={selected === item.id ? "page" : undefined}
          className={cn("inline-flex items-center", pillControl, selected === item.id ? "bg-brand text-brand-foreground" : "text-ink-muted hover:bg-brand-soft hover:text-ink")}>
          {item.label}
        </Link>)}
      </div>
    </nav>
  );
}
