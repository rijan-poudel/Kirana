"use client";

import { Pause, RotateCcw, X } from "lucide-react";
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
      <PopoverTrigger aria-label={`Held bills (${heldBills.length})`} className={cn("relative grid size-11 shrink-0 place-items-center rounded-control bg-surface text-sm font-medium text-ink shadow-sm focus-visible:outline-2 focus-visible:outline-ring sm:flex sm:w-auto sm:gap-1.5 sm:px-3", className)}>
        <Pause className="size-4" aria-hidden="true" /><span className="hidden sm:inline">{lang === "ne" ? "थाँती" : "Held"} {heldBills.length}</span><span className="absolute -right-0.5 -top-0.5 rounded-full bg-brand px-1.5 text-xs text-brand-foreground sm:hidden">{heldBills.length}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-2 rounded-card p-3">
        <p className="px-1 text-sm font-semibold">{lang === "ne" ? "थाँती राखिएका बिलहरू" : "Held bills"}</p>
        {heldBills.map((bill) => (
          <div
            key={bill.id}
            className="group flex min-h-12 items-center justify-between gap-2 rounded-xl bg-surface-muted px-3 py-1 text-ink"
          >
            <button
              type="button"
              onClick={() => { onRestore(bill); setOpen(false); }}
              className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-2 rounded-control text-sm focus-visible:outline-2 focus-visible:outline-ring"
              title="Click to restore this bill"
            >
              <RotateCcw className="size-4 shrink-0 text-ink-muted" />
              <span>{bill.label}</span>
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
