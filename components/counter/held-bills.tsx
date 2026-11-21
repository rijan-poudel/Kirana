"use client";

import { Layers, RotateCcw, X } from "lucide-react";
import type { HeldBill } from "@/hooks/use-held-bills";
import { formatNPR } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useState } from "react";

export function HeldBillsBar({
  heldBills,
  onRestore,
  onRemove,
  className,
}: {
  heldBills: HeldBill[];
  onRestore: (held: HeldBill) => void;
  onRemove: (id: string) => void;
  className?: string;
}) {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  if (heldBills.length === 0) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={`Held bills (${heldBills.length})`} title={lang === "ne" ? "थाँती बिलहरू" : "Held bills"} className={cn("relative grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface-muted text-ink transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", className)}>
        <Layers className="size-4" aria-hidden="true" />
        <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 grid min-w-4.5 h-4.5 place-items-center rounded-full bg-brand px-1 text-[10px] font-semibold tabular-nums text-brand-foreground ring-2 ring-surface">{heldBills.length > 99 ? "99+" : heldBills.length}</span>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={lang === "ne" ? "थाँती बिलहरू" : "Held bills"} className="w-80 max-h-[min(24rem,var(--available-height))] space-y-2 overflow-y-auto rounded-card p-3">
        <p className="px-1 text-sm font-semibold">{lang === "ne" ? "थाँती राखिएका बिलहरू" : "Held bills"}</p>
        {heldBills.map((bill) => (
          <div
            key={bill.id}
            className="group flex min-h-12 items-center justify-between gap-2 rounded-xl bg-surface-muted px-3 py-1 text-ink"
          >
            <button
              type="button"
              onClick={() => { onRestore(bill); setOpen(false); }}
              className="grid min-h-14 min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 rounded-control py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-ring"
              title="Click to restore this bill"
            >
              <RotateCcw className="row-span-2 size-4 shrink-0 text-ink-muted" />
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{bill.label}</span>
              <span className="col-start-2 flex min-w-0 flex-wrap items-center gap-2">
              {bill.discount && bill.discount.type === "percent" && (
                <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand-ink">
                  −{bill.discount.value}%
                </span>
              )}
              {bill.discount && bill.discount.type === "flat" && (
                <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand-ink">
                  −{formatNPR(bill.discount.value)}
                </span>
              )}
              <Amount value={bill.total} size="sm" color="default" weight="semibold" />
              </span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(bill.id);
              }}
              className="grid size-11 shrink-0 place-items-center rounded-control text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text focus-visible:outline-2 focus-visible:outline-ring"
              aria-label={`Discard ${bill.label}`}
              title="Discard held bill"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
