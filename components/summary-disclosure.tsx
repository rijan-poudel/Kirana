"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, X } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language";

export function SummaryDisclosure({ label, children, floating = false, closeLabel, open: controlledOpen, onOpenChange }: { label: string; children: ReactNode; floating?: boolean; closeLabel?: string; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const { t } = useLanguage();
  if (floating) return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-card bg-surface px-3 py-2 text-left text-sm font-semibold text-ink-muted hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring">
      {label}<ChevronDown className="size-4 shrink-0" aria-hidden="true" />
    </PopoverTrigger>
    <PopoverContent align="start" aria-label={label} className="w-[48rem]">
      <div className="flex items-center justify-between gap-3 border-b border-border pb-2"><h2 className="text-sm font-semibold text-ink">{label}</h2><Button type="button" variant="ghost" size="icon" aria-label={closeLabel ?? t("Close account summary", "खाता सारांश बन्द गर्नुहोस्")} onClick={() => setOpen(false)}><X /></Button></div>
      <div className="space-y-3">{children}</div>
    </PopoverContent>
  </Popover>;
  return (
    <details className="group rounded-2xl bg-surface">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-3 py-2 text-sm font-semibold text-ink-muted hover:bg-brand-soft hover:text-ink focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 px-3 pb-3">{children}</div>
    </details>
  );
}
