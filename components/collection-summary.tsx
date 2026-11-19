import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type SummaryItem = {
  label: string;
  value: ReactNode;
  onClick?: () => void;
  active?: boolean;
  tone?: "default" | "warning" | "danger";
};

/** Compact, actionable information that stays visible while detailed totals are collapsed. */
export function CollectionSummary({ label, items }: { label: string; items: SummaryItem[] }) {
  return <section aria-label={label} className="grid grid-cols-3 gap-2 rounded-2xl border border-border bg-surface p-1">
    {items.map((item) => {
      const className = cn("min-w-0 rounded-xl px-2 py-1.5 text-left sm:px-3", item.onClick && "cursor-pointer transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-ring", item.active && "bg-brand-soft");
      const content = <>
        <span className="block min-h-8 text-xs leading-4 text-ink-muted">{item.label}</span>
        <span className={cn("block text-sm font-semibold leading-snug tabular-nums [overflow-wrap:anywhere] sm:text-lg", item.tone === "danger" ? "text-status-danger-text" : item.tone === "warning" ? "text-status-warning-text" : "text-ink")}>{item.value}</span>
      </>;
      return item.onClick
        ? <button key={item.label} type="button" onClick={item.onClick} aria-pressed={item.active ?? false} className={className}>{content}</button>
        : <div key={item.label} className={className}>{content}</div>;
    })}
  </section>;
}
