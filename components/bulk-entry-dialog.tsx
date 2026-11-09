"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, Ellipsis, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { importBulkEntries } from "@/actions/shop-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChoiceInput } from "@/components/ui/choice-input";
import ScanDialog from "@/app/scan-dialog";
import { BASE_UNITS, PACK_NAMES } from "@/lib/constants";
import { FormField } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { InfoTip } from "@/components/ui/info-tip";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BULK_ENTRY_LIMIT, bulkColumns, bulkProduct, parseBulkRows, type BulkEntryKind } from "@/lib/bulk-entry";

const empty = { pasted: "", rows: [[""]] };
const packColumns = [7, 8, 9];
function rowHasValues(row: string[]) {
  return row.some((cell) => cell?.trim());
}

function rowHasPack(row: string[]) {
  return packColumns.some((index) => row[index]?.trim()) || row[12] === "pack";
}
const productColumns = [
  { index: 0, label: "Product", example: "KitKat", width: "min-w-44" },
  { index: 4, label: "Buy each (Rs.)", example: "35", width: "min-w-20" },
  { index: 5, label: "Sell each (Rs.)", example: "50", width: "min-w-20" },
  { index: 7, label: "Pack type", example: "Carton", width: "min-w-28" },
  { index: 8, label: "Pieces per pack", example: "24", width: "min-w-20" },
  { index: 9, label: "Sell / pack (Rs.)", example: "", width: "min-w-20" },
  { index: 6, label: "Opening stock", example: "120", width: "min-w-36" },
];

export function BulkEntryDialog({ kind, controlled, categories = [], units = [], packs = [] }: {
  kind: BulkEntryKind;
  categories?: string[];
  units?: string[];
  packs?: string[];
  controlled?: { open: boolean; setOpen: (open: boolean) => void };
}) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = useState(false);
  const { open, setOpen } = controlled ?? { open: internalOpen, setOpen: setInternalOpen };
  const draft = useEntryDraft(`bulk:${kind}`, empty);
  const { rows, pasted } = draft.value;
  const [pasteMode, setPasteMode] = useState(kind === "customers");
  const [showPacks, setShowPacks] = useState(false);
  const [scanRow, setScanRow] = useState<number | null>(null);
  const [detailRow, setDetailRow] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [errorRow, setErrorRow] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [pasteReview, setPasteReview] = useState<ReturnType<typeof parseBulkRows> | null>(null);
  const input = pasteMode ? pasted : rows.map((row) =>
    rowHasValues(row) ? Array.from({ length: Math.max(2, row.length) }, (_, i) => row[i] ?? "").join("\t") : "",
  ).join("\n");
  const hasRows = Boolean(input.trim());
  const enteredCount = rows.filter(rowHasValues).length;
  const visibleColumns = productColumns.filter(({ index }) => showPacks || !packColumns.includes(index));

  function updateCell(rowIndex: number, index: number, value: string) {
    draft.set("rows", (current) => current.map((row, i) => {
      if (i !== rowIndex) return row;
      const next = Array.from({ length: Math.max(row.length, index + 1) }, (_, i) => row[i] ?? "");
      next[index] = value.replace(/[\t\r\n]/g, " ");
      return next;
    }));
    setError("");
    setErrorRow(null);
  }

  function showError(message: string) {
    setError(message);
    const match = /^Row (\d+):/.exec(message);
    const index = match && !pasteMode ? Number(match[1]) - 1 : null;
    setErrorRow(index);
    if (index !== null) {
      requestAnimationFrame(() => document.getElementById(`bulk-product-row-${index}`)?.scrollIntoView({ block: "nearest" }));
    }
  }

  function movePasteToTable() {
    setError("");
    try {
      const imported = parseBulkRows(kind, pasted).map(({ cells }) => cells);
      const existing = rows.filter(rowHasValues);
      if (existing.length + imported.length > BULK_ENTRY_LIMIT) {
        throw new Error(`The table can hold ${BULK_ENTRY_LIMIT} products. Save the current table before moving in this batch.`);
      }
      const nextRows = [...existing, ...imported];
      draft.update({ pasted: "", rows: nextRows });
      setPasteMode(false);
      setShowPacks(nextRows.some(rowHasPack));
      setPasteReview(null);
      setDetailRow(null);
      setErrorRow(null);
      requestAnimationFrame(() => document.getElementById(`bulk-product-row-${existing.length}`)?.querySelector("input")?.focus());
    } catch (failure) {
      showError(failure instanceof Error ? failure.message : "Couldn’t read the pasted rows.");
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || !hasRows) return;
    setError("");
    setErrorRow(null);
    setSaving(true);
    try {
      const parsed = parseBulkRows(kind, input);
      if (kind === "products") {
        for (const row of parsed) {
          try {
            bulkProduct(row.cells);
          } catch (failure) {
            showError(`Row ${row.number}: ${failure instanceof Error ? failure.message : "Check this product."}`);
            return;
          }
        }
      }
      if (pasteMode && !pasteReview) {
        setPasteReview(parsed);
        return;
      }
      const result = await importBulkEntries(kind, input);
      if (!result.ok) {
        showError(result.error);
        return;
      }
      toast.success(`Added ${result.data.count} ${kind}.`);
      setOpen(false);
      const remaining = pasteMode ? { pasted: "", rows } : { pasted, rows: empty.rows };
      const keepPasted = Boolean(remaining.pasted.trim());
      const keepRows = remaining.rows.some(rowHasValues);
      if (keepPasted || keepRows) draft.update(remaining);
      else draft.clear(empty);
      setPasteMode(keepPasted || kind === "customers");
      setDetailRow(null);
      setShowPacks(keepRows && remaining.rows.some(rowHasPack));
      setPasteReview(null);
      router.refresh();
    } catch (failure) {
      showError(failure instanceof Error ? failure.message : "Couldn’t confirm the save. Check the list before retrying.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {!controlled && <Button variant="outline" onClick={() => setOpen(true)}>Bulk add {kind}</Button>}
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent glance>
          <form onSubmit={save} className="min-w-0 space-y-4">
            <DialogHeader>
              <DialogTitle>{kind === "products" ? "Add multiple products" : "Bulk add customers"}</DialogTitle>
              <DialogDescription>
                {kind === "products" ? "Enter the name, buy price, and at least one selling price. Opening stock and pack details are optional." : "Paste names, phone numbers and addresses."}
              </DialogDescription>
            </DialogHeader>
            {draft.saved && <Button type="button" variant="outline" onClick={() => {
              if (draft.saved?.pasted.trim() && !draft.saved.rows.some(rowHasValues)) setPasteMode(true);
              if (draft.saved?.rows.some(rowHasPack)) setShowPacks(true);
              setPasteReview(null);
              draft.resume();
            }}>Continue draft</Button>}
            {pasteMode ? (
              <div className="space-y-2">
                <p className="text-sm text-ink-muted">{bulkColumns[kind].join(" · ")}</p>
                {kind === "products" && enteredCount > 0 && (
                  <p className="text-sm text-ink-muted">{enteredCount} product {enteredCount === 1 ? "row is" : "rows are"} still in the table.</p>
                )}
                <Textarea aria-label={`Paste ${kind} rows`} rows={6} maxLength={100_000} disabled={saving} value={pasted}
                  placeholder={kind === "customers" ? "Example Customer\t9800000000\tExample address" : "KitKat\tSnacks\t\tpcs\t35\t50\t120\tCarton\t24\t1100"}
                  onChange={(event) => { draft.set("pasted", event.target.value); setPasteReview(null); setError(""); }} />
                {kind === "products" && <Button type="button" variant="outline" size="sm" disabled={saving || !hasRows} onClick={movePasteToTable}>
                  {enteredCount ? "Add pasted rows to table" : "Edit pasted rows in table"}
                </Button>}
                {pasteReview && (
                  <>
                    <p className="text-sm">{pasteReview.length} rows ready to save.</p>
                    <div className="max-h-52 overflow-auto rounded-xl border border-border">
                      <table className="w-full text-left text-sm">
                        <thead><tr>{bulkColumns[kind].map((column) => <th key={column} scope="col" className="p-2">{column}</th>)}</tr></thead>
                        <tbody>{pasteReview.map(({ number, cells }) => (
                          <tr key={number} className="border-t border-border">
                            {bulkColumns[kind].map((column, index) => <td key={column} className="p-2">{cells[index] || "—"}</td>)}
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" aria-expanded={showPacks} disabled={saving}
                    onClick={() => setShowPacks(!showPacks)}>{showPacks ? "Hide pack fields" : "Add carton or pack details"}</Button>
                  <InfoTip label="How pack prices work">
                    Choose a pack type and enter how many units it contains. You can count opening stock in pieces or packs. Leave the pack price blank to use the piece price × pieces per pack.
                  </InfoTip>
                </div>
                <div className="md:max-h-[50dvh] md:overflow-auto md:rounded-xl md:border md:border-border" tabIndex={0} role="region" aria-label="Product entry table">
                  <table className="block w-full text-left text-sm md:table md:min-w-[44rem] md:border-collapse">
                    <thead className="hidden bg-surface-muted text-ink md:sticky md:top-0 md:z-10 md:table-header-group">
                      <tr>
                        <th scope="col" className="px-2 py-2">#</th>
                        {visibleColumns.map(({ index, label, width }) => (
                          <th key={index} scope="col" className={`border-l border-border px-2 py-2 font-semibold ${width}`}>{label}</th>
                        ))}
                        <th scope="col" className="border-l border-border px-2 py-2"><span className="sr-only">Row actions</span></th>
                      </tr>
                    </thead>
                    <tbody className="grid gap-3 md:table-row-group">
                      {rows.map((row, rowIndex) => {
                        const calculated = Number(row[5]) * Number(row[8]);
                        const packLabel = row[7]?.trim() || "Carton";
                        const stockInPacks = row[12] === "pack";
                        const baseUnit = row[3]?.trim() || "pcs";
                        const openingUnits = Number(row[6]) * Number(row[8]);
                        return (
                          <tr key={rowIndex} id={`bulk-product-row-${rowIndex}`} className={`grid grid-cols-2 gap-x-2 rounded-xl border border-border p-2 md:table-row md:border-0 md:p-0 ${errorRow === rowIndex ? "bg-status-danger-bg" : "even:bg-surface-muted/40"}`}>
                            <th scope="row" className="col-span-2 px-2 py-1.5 font-medium md:border-t md:border-border"><span className="md:hidden">Product </span>{rowIndex + 1}</th>
                            {visibleColumns.map(({ index, label, example }) => (
                              <td key={index} className={`min-w-0 p-1.5 md:border-t md:border-l md:border-border ${index === 0 || index === 6 ? "col-span-2" : ""}`}>
                                <span aria-hidden="true" className="mb-1 block text-xs font-medium md:hidden">{label}</span>
                                {index === 7 ? (
                                  <ChoiceInput id={`bulk-pack-${rowIndex}`} label={`Row ${rowIndex + 1}, Pack type`}
                                    value={row[7] ?? ""} options={[...new Set([...PACK_NAMES, ...packs, ...rows.flatMap((item, i) => i !== rowIndex && item[7] ? [item[7]] : [])])]}
                                    placeholder="Carton" disabled={saving} onChange={(value) => updateCell(rowIndex, 7, value)} />
                                ) : (
                                  <div className={index === 0 ? "relative" : index === 6 ? "flex items-center gap-1" : undefined}>
                                    <Input aria-label={`Row ${rowIndex + 1}, ${label}`}
                                      data-after-choice={index === 8 ? `bulk-pack-${rowIndex}` : undefined}
                                      value={row[index] ?? ""} disabled={saving} inputMode={index === 0 ? undefined : "decimal"}
                                      className={index === 0 ? "pr-10" : index === 6 ? "min-w-0" : undefined}
                                      placeholder={index === 9 && calculated > 0 ? String(Math.round(calculated * 100) / 100) : rowIndex === 0 ? example : undefined}
                                      onChange={(event) => updateCell(rowIndex, index, event.target.value)} />
                                    {index === 6 && (stockInPacks || Number(row[8]) >= 2 ? (
                                      <Select value={stockInPacks ? "pack" : "base"} disabled={saving}
                                        onValueChange={(value) => updateCell(rowIndex, 12, value === "pack" ? "pack" : "")}>
                                        <SelectTrigger aria-label={`Row ${rowIndex + 1}, Stock unit`} className="max-w-24 shrink-0">
                                          <span className="truncate">{stockInPacks ? packLabel : baseUnit}</span>
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="base">{baseUnit}</SelectItem>
                                          {Number(row[8]) >= 2 && <SelectItem value="pack">{packLabel}</SelectItem>}
                                        </SelectContent>
                                      </Select>
                                    ) : <span className="shrink-0 text-xs text-ink-muted">{baseUnit}</span>)}
                                    {index === 0 && <Button type="button" variant="ghost" size="icon-sm" disabled={saving}
                                      className="absolute right-1 top-1/2 -translate-y-1/2"
                                      aria-label={`Scan barcode for row ${rowIndex + 1}`} title={row[2] ? `Barcode: ${row[2]}` : "Scan barcode"}
                                      onClick={() => setScanRow(rowIndex)}><Camera /></Button>}
                                  </div>
                                )}
                                {index === 6 && stockInPacks && row[6]?.trim() && Number(row[8]) >= 2 && Number.isSafeInteger(openingUnits) && openingUnits >= 0 && (
                                  <p className="mt-1 text-xs text-ink-muted">{openingUnits} {baseUnit} total</p>
                                )}
                                {index === 0 && errorRow === rowIndex && (
                                  <p className="mt-1 text-xs text-danger" role="alert">{error.replace(/^Row \d+: /, "")}</p>
                                )}
                              </td>
                            ))}
                            <td className="col-span-2 p-1 md:border-t md:border-l md:border-border">
                              <div className="flex">
                                <Button type="button" variant="ghost" size="icon-sm" disabled={saving} aria-label={`More details for row ${rowIndex + 1}`}
                                  aria-expanded={detailRow === rowIndex} onClick={() => {
                                    setDetailRow(detailRow === rowIndex ? null : rowIndex);
                                    if (detailRow !== rowIndex) {
                                      requestAnimationFrame(() => document.getElementById("bulk-product-details")?.scrollIntoView({ block: "nearest" }));
                                    }
                                  }}><Ellipsis /></Button>
                                {rows.length > 1 && <Button type="button" variant="ghost" size="icon-sm" disabled={saving} aria-label={`Remove row ${rowIndex + 1}`}
                                  onClick={() => { draft.set("rows", rows.filter((_, i) => i !== rowIndex)); setDetailRow(null); setError(""); setErrorRow(null); }}><Trash2 /></Button>}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {detailRow !== null && rows[detailRow] && (
                  <fieldset id="bulk-product-details" disabled={saving} className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3 sm:grid-cols-3">
                    <legend className="px-1 text-sm font-semibold">More details for row {detailRow + 1}</legend>
                    {[[1, "Category"], [2, "Barcode"], [3, "Unit"], [10, "Wholesale / unit (Rs.)"], [11, "Extra packs"]].map(([index, label]) => {
                      const i = Number(index);
                      const id = `bulk-detail-${i}`;
                      return (
                        <FormField key={i} htmlFor={id} label={label} hint={i === 11 ? "Optional spreadsheet format: name|pieces|use|price" : undefined}>
                          {i === 1 || i === 3 ? (
                            <ChoiceInput id={id} value={rows[detailRow][i] || (i === 3 ? "pcs" : "")}
                              options={i === 1 ? categories : [...new Set([...BASE_UNITS, ...units])]}
                              onChange={(value) => updateCell(detailRow, i, value)} />
                          ) : <Input id={id} value={rows[detailRow][i] ?? ""}
                            onChange={(event) => updateCell(detailRow, i, event.target.value)} />}
                        </FormField>
                      );
                    })}
                  </fieldset>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" variant="outline" disabled={saving || rows.length >= BULK_ENTRY_LIMIT} onClick={() => {
                    draft.set("rows", [...rows, [""]]);
                    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[aria-label="Row ${rows.length + 1}, Product"]`)?.focus());
                  }}><Plus /> Add row</Button>
                  <span className="text-sm text-ink-muted">{enteredCount} of {BULK_ENTRY_LIMIT} rows filled</span>
                </div>
              </>
            )}
            {error && (pasteMode || errorRow === null || !rows[errorRow]) && <p className="text-sm text-danger" role="alert">{error}</p>}
            <DialogFooter showCloseButton={!saving}>
              {kind === "products" && <Button type="button" variant="ghost" disabled={saving} onClick={() => { setPasteMode(!pasteMode); setPasteReview(null); setError(""); setErrorRow(null); }}>
                {pasteMode ? "Back to table" : pasted.trim() ? "Open pasted draft" : "Paste from spreadsheet"}
              </Button>}
              <Button type="submit" aria-busy={saving} disabled={saving || !hasRows}>{saving ? "Saving…" : pasteMode && !pasteReview ? "Review rows" : `Save ${kind}`}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {scanRow !== null && (
        <ScanDialog open onOpenChange={(next) => { if (!next) setScanRow(null); }} onDetected={(code) => {
          updateCell(scanRow, 2, code);
          setScanRow(null);
          toast.success(`Barcode added to row ${scanRow + 1}.`);
        }} />
      )}
    </>
  );
}
