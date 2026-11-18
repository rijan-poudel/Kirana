"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
      <div className="hidden flex-wrap gap-x-4 gap-y-1 border-b border-border sm:flex">
        {items.map((item) => <Link key={item.id} href={sectionHref(item.id)} prefetch={false}
          aria-current={selected === item.id ? "page" : undefined}
          className="inline-flex min-h-10 items-center border-b-2 border-transparent px-1 text-sm text-ink-muted hover:text-ink aria-[current=page]:border-brand aria-[current=page]:font-semibold aria-[current=page]:text-brand-ink">
          {item.label}
        </Link>)}
      </div>
    </nav>
  );
}
