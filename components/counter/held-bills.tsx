"use client";

import { Pause, RotateCcw, X } from "lucide-react";
import type { HeldBill } from "@/hooks/use-held-bills";
import { formatNPR } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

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
  if (heldBills.length === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-2xl border border-status-warning-border/70 bg-status-warning-bg/40 p-2 text-xs",
        className
      )}
    >
      <div className="flex items-center gap-1.5 font-bold text-status-warning-text px-1">
        <Pause className="h-3.5 w-3.5" />
        <span>{lang === "ne" ? "थाँती राखिएका बिलहरू:" : "Held Bills:"}</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {heldBills.map((bill) => (
          <div
            key={bill.id}
            className="group flex items-center gap-1.5 rounded-full border border-status-warning-border bg-surface px-2.5 py-1 text-ink shadow-2xs transition-colors hover:border-brand/40"
          >
            <button
              type="button"
              onClick={() => onRestore(bill)}
              className="flex items-center gap-1.5 font-semibold text-xs cursor-pointer hover:text-brand-ink"
              title="Click to restore this bill"
            >
              <RotateCcw className="h-3 w-3 text-status-warning-text group-hover:text-brand-ink" />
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
              <Amount value={bill.total} size="sm" color="warning" weight="bold" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(bill.id);
              }}
              className="ml-1 rounded-full p-0.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text cursor-pointer"
              title="Discard held bill"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
