"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { importBulkEntries } from "@/actions/shop-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { BULK_ENTRY_LIMIT, bulkColumns, parseBulkRows, type BulkEntryKind } from "@/lib/bulk-entry";

export function BulkEntryDialog({ kind }: { kind: BulkEntryKind }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [reviewed, setReviewed] = useState<ReturnType<typeof parseBulkRows> | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const columns = bulkColumns[kind];
  const example = kind === "customers"
    ? "Example Customer\t9800000000\tExample address"
    : "KitKat\tSnacks\t\tpacket\t35\t50\t120\tBox\t12\t500";

  async function save() {
    if (!reviewed || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await importBulkEntries(kind, input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(`Added ${result.data.count} ${kind}.`);
      setOpen(false);
      setInput("");
      setReviewed(null);
      router.refresh();
    } catch {
      setError("Could not confirm the batch. Review your list before trying again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Bulk add {kind}</Button>
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Bulk add {kind}</DialogTitle>
            <DialogDescription>Copy up to {BULK_ENTRY_LIMIT} rows from your spreadsheet and paste them here. Use the column order below.</DialogDescription>
          </DialogHeader>
          <p className="text-sm font-semibold">{columns.join(" · ")}</p>
          <p className="text-sm text-ink-muted">
            {kind === "customers"
              ? "Name and phone are required. Address is optional. Keep phone cells as text so leading zeros are preserved."
              : "Enter costs, retail prices, and opening stock in base units such as packets. For wholesale boxes, enter the pack name, number of packets, and price of the entire box. Enter a loose wholesale price only if it differs from retail. Leave retail blank for wholesale-only items."}
          </p>
          {kind === "products" && (
            <p className="text-sm text-ink-muted">
              For multiple packs, use the Extra packs column. Example <code>ct|120|purchase; box|12|wholesale|500; mala|5|retail|230</code>.
              Use <code>both</code> with the retail price first and wholesale price second.
            </p>
          )}
          <div>
            <Button type="button" size="sm" variant="outline" onClick={async () => {
              try {
                await navigator.clipboard.writeText(columns.join("\t"));
                toast.success("Column headings copied.");
              } catch {
                setError("Clipboard unavailable. Use the column order shown above.");
              }
            }}>Copy column headings</Button>
          </div>
          <Textarea
            aria-label={`Paste ${kind} rows`}
            rows={7}
            maxLength={100_000}
            disabled={saving}
            value={input}
            placeholder={example}
            onChange={(event) => {
              setInput(event.target.value);
              setError("");
              setReviewed(null);
            }}
          />
          {reviewed && (
            <div className="max-h-52 overflow-auto rounded border border-border">
              <table className="w-full text-left text-xs">
                <thead><tr><th className="p-2">Row</th>{columns.map((column) => <th key={column} className="p-2">{column}</th>)}</tr></thead>
                <tbody>{reviewed.slice(0, 8).map(({ number, cells }) => (
                  <tr key={number} className="border-t border-border">
                    <td className="p-2">{number}</td>
                    {columns.map((column, index) => <td className="p-2" key={column}>{cells[index] || "—"}</td>)}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {reviewed && <p className="text-sm">{reviewed.length} rows ready to check and save{reviewed.length > 8 ? " · Showing the first 8" : ""}.</p>}
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          <DialogFooter showCloseButton={!saving}>
            {reviewed ? (
              <Button onClick={save} disabled={saving}>{saving ? "Saving…" : `Add ${reviewed.length} ${kind}`}</Button>
            ) : (
              <Button disabled={!input.trim()} onClick={() => {
                try {
                  setReviewed(parseBulkRows(kind, input));
                  setError("");
                } catch (error) {
                  setError(error instanceof Error ? error.message : "Could not read the pasted rows.");
                }
              }}>Review rows</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
