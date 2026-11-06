import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function SummaryDisclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-border bg-surface">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-3 py-2 text-sm font-semibold text-ink-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 border-t border-border p-3">{children}</div>
    </details>
  );
}
