"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { importBulkEntries } from "@/actions/shop-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChoiceInput } from "@/components/ui/choice-input";
import { BASE_UNITS } from "@/lib/constants";
import { FormField } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { InfoTip } from "@/components/ui/info-tip";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { Textarea } from "@/components/ui/textarea";
import { BULK_ENTRY_LIMIT, bulkColumns, parseBulkRows, type BulkEntryKind } from "@/lib/bulk-entry";

export function BulkEntryDialog({ kind, controlled, categories = [], units = [] }: {
  kind: BulkEntryKind;
  categories?: string[];
  units?: string[];
  controlled?: { open: boolean; setOpen: (open: boolean) => void };
}) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = useState(false);
  const { open, setOpen } = controlled ?? { open: internalOpen, setOpen: setInternalOpen };
  const draft = useEntryDraft(`bulk:${kind}`, { pasted: "", rows: [[""]] });
  const { rows, pasted } = draft.value;
  const [pasteMode, setPasteMode] = useState(kind === "customers");
  const input = pasteMode ? pasted : rows.filter((row) => row.some((cell) => cell.trim())).map(
    (row) => Array.from({ length: Math.max(2, row.length) }, (_, index) => row[index] ?? "").join("\t"),
  ).join("\n");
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
      draft.clear({ pasted: "", rows: [[""]] });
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
      {!controlled && <Button variant="outline" onClick={() => setOpen(true)}>Bulk add {kind}</Button>}
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent glance>
          <DialogHeader>
            <DialogTitle>Bulk add {kind}</DialogTitle>
            <DialogDescription>Enter up to {BULK_ENTRY_LIMIT} rows, then review and save them together.</DialogDescription>
          </DialogHeader>
          {draft.saved && <Button variant="outline" onClick={() => { draft.resume(); setReviewed(null); }}>Continue draft</Button>}
          {kind === "products" && (
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => { setPasteMode(!pasteMode); setReviewed(null); }}>
                {pasteMode ? "Enter rows here" : "Paste rows"}
              </Button>
              <InfoTip label="Bulk entry help">
                Cost, retail and opening stock use the base unit. For a wholesale box, enter its name, the number of units inside and the price of the whole box.
              </InfoTip>
            </div>
          )}
          {pasteMode ? (
            <>
              <p className="text-sm text-ink-muted">{columns.join(" · ")}</p>
              <Textarea aria-label={`Paste ${kind} rows`} rows={6} maxLength={100_000} disabled={saving} value={pasted}
                placeholder={example} onChange={(event) => {
                  draft.update({ rows, pasted: event.target.value });
                  setError("");
                  setReviewed(null);
                }} />
            </>
          ) : (
            <>
              <div className="space-y-3">
                {rows.map((row, rowIndex) => {
                  const renderField = (column: string, index: number) => {
                    const id = `bulk-${kind}-${rowIndex}-${index}`;
                    const update = (value: string) => {
                      const next = [...row];
                      next[index] = value.replace(/[\t\r\n]/g, " ");
                      draft.update({ pasted, rows: rows.map((cells, i) => i === rowIndex ? next : cells) });
                      setReviewed(null);
                      setError("");
                    };
                    return (
                      <FormField key={column} label={column} htmlFor={id}>
                        {index === 1 || index === 3 ? (
                          <ChoiceInput id={id} value={row[index] ?? ""} onChange={update}
                            options={index === 1 ? categories : [...new Set([...BASE_UNITS, ...units])]} />
                        ) : (
                          <Input id={id} aria-label={`Row ${rowIndex + 1}, ${column}`} value={row[index] ?? ""} disabled={saving}
                            inputMode={index >= 4 && index <= 10 && index !== 7 ? "decimal" : undefined}
                            onChange={(event) => update(event.target.value)} />
                        )}
                      </FormField>
                    );
                  };

                  return (
                    <section key={rowIndex} aria-label={`Product ${rowIndex + 1}`} className="space-y-3 rounded-xl border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold">Product {rowIndex + 1}</h3>
                        {rows.length > 1 && <Button variant="ghost" size="sm" disabled={saving} onClick={() => {
                          draft.update({ pasted, rows: rows.filter((_, index) => index !== rowIndex) });
                          setReviewed(null);
                        }}>Remove</Button>}
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{columns.slice(0, 7).map(renderField)}</div>
                      <details className="rounded-lg bg-surface-muted px-3 py-2">
                        <summary className="cursor-pointer font-medium">Wholesale and packs</summary>
                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {columns.slice(7).map((column, index) => renderField(column, index + 7))}
                        </div>
                        <div className="mt-2 flex items-center gap-1 text-xs text-ink-muted">
                          Extra packs format
                          <InfoTip label="Extra packs format">Use box|12|wholesale|500 for a wholesale box. Separate multiple packs with semicolons. Use purchase for receiving only, retail for a retail pack, or both with retail price first and wholesale price second.</InfoTip>
                        </div>
                      </details>
                    </section>
                  );
                })}
              </div>
              <Button className="justify-self-start" variant="outline" disabled={saving || rows.length >= BULK_ENTRY_LIMIT} onClick={() => {
                draft.update({ pasted, rows: [...rows, [""]] });
                setReviewed(null);
              }}>Add row</Button>
            </>
          )}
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
