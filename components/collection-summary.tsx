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
  return <section aria-label={label} className="grid grid-cols-3 gap-2 sm:gap-3">
    {items.map((item) => {
      const className = cn("flex min-w-0 flex-col justify-between gap-2 rounded-card border border-border bg-surface px-3 py-3 text-left sm:gap-2.5 sm:px-4 sm:py-3.5", item.onClick && "cursor-pointer border-control-border transition-colors hover:border-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring", item.active && "border-brand bg-brand hover:bg-brand");
      const content = <>
        <span className={cn("block text-xs leading-4", item.active ? "text-brand-foreground/80" : "text-ink-muted")}>{item.label}</span>
        <span className={cn("block text-sm font-semibold leading-snug tabular-nums [overflow-wrap:anywhere] sm:text-lg", item.active ? "text-brand-foreground" : item.tone === "danger" ? "text-status-danger-text" : item.tone === "warning" ? "text-status-warning-text" : "text-ink")}>{item.value}</span>
      </>;
      return item.onClick
        ? <button key={item.label} type="button" onClick={item.onClick} aria-pressed={item.active ?? false} className={className}>{content}</button>
        : <div key={item.label} className={className}>{content}</div>;
    })}
  </section>;
}
