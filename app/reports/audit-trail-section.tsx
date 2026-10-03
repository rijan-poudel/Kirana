import { ScrollText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";

/**
 * The books' change trail (ROADMAP #23): what was voided, corrected, paid,
 * refunded, restocked, counted or restored — newest first, in plain sentences.
 * Server-rendered straight from the AuditLog table; the newest 50 entries are
 * shown and the full history stays in the database (and every backup).
 */

const ACTION_LABEL: Record<string, { label: string; variant: "destructive" | "warning" | "success" | "info" | "muted" }> = {
  void: { label: "Voided", variant: "destructive" },
  edit_bill: { label: "Corrected", variant: "warning" },
  price_change: { label: "Prices", variant: "warning" },
  product_update: { label: "Product", variant: "muted" },
  stock_adjust: { label: "Stock", variant: "muted" },
  stock_count: { label: "Count", variant: "muted" },
  payment: { label: "Payment", variant: "success" },
  payout: { label: "Refund", variant: "info" },
  supplier_payment: { label: "Vendor paid", variant: "success" },
  delete_product: { label: "Removed", variant: "destructive" },
  delete_bill: { label: "Bill deleted", variant: "destructive" },
  update_bill: { label: "Bill corrected", variant: "warning" },
  restore: { label: "Restore", variant: "info" },
  pin: { label: "PIN", variant: "info" },
};

export default function AuditTrailSection({ logs }: { logs: { id: string; action: string; summary: string; createdAt: Date }[] }) {
  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
        <ScrollText size={18} /> Books change trail
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Every correction to the books — voids, bill edits, price changes, stock corrections, payments, restores — is
        written down here as it happens, with the numbers it changed. Newest {logs.length === 50 ? "50" : `${logs.length}`}{" "}
        {logs.length === 1 ? "entry" : "entries"}; the full trail rides every backup.
      </p>
      {logs.length === 0 ? (
        <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
          Nothing has corrected the books yet — voids, edits and payments will appear here as they happen.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border/60">
          {logs.map((log) => {
            const meta = ACTION_LABEL[log.action] ?? { label: log.action, variant: "muted" as const };
            return (
              <li key={log.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{log.summary}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(log.createdAt)}</p>
                </div>
                <Badge variant={meta.variant} className="mt-0.5 shrink-0">
                  {meta.label}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
