"use client";

import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function InfoTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger aria-label={label} type="button" className="inline-grid size-7 shrink-0 place-items-center coarse:size-11 rounded-full text-ink-muted hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring">
        <Info size={15} />
      </PopoverTrigger>
      <PopoverContent className="max-h-[min(18rem,var(--available-height))] w-64 overflow-auto text-sm leading-relaxed">{children}</PopoverContent>
    </Popover>
  );
}
