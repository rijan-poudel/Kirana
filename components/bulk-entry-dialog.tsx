"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, Ellipsis, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { importBulkEntries } from "@/actions/shop-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChoiceInput } from "@/components/ui/choice-input";
import dynamic from "next/dynamic";
import { BASE_UNITS, PACK_NAMES } from "@/lib/constants";
import { FormField } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { InfoTip } from "@/components/ui/info-tip";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BULK_ENTRY_LIMIT, bulkColumns, bulkProduct, parseBulkRows, type BulkEntryKind } from "@/lib/bulk-entry";

import { formatNPR, formatQuantity } from "@/lib/format";

const ScanDialog = dynamic(() => import("@/app/scan-dialog"));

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
  { index: 3, label: "Stock pack", example: "packet", width: "min-w-24" },
  { index: 4, label: "Cost / stock pack (Rs.)", example: "35", width: "min-w-20" },
  { index: 5, label: "Sell / stock pack (Rs.)", example: "50", width: "min-w-20" },
  { index: 7, label: "Pack type", example: "Carton", width: "min-w-28" },
  { index: 8, label: "Units per pack", example: "24", width: "min-w-20" },
  { index: 9, label: "Sell / larger pack (Rs.)", example: "", width: "min-w-20" },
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
  const savingRef = useRef(false);
  const [activeRow, setActiveRow] = useState<number | null>(null);
  const [pasteReview, setPasteReview] = useState<ReturnType<typeof parseBulkRows> | null>(null);
  const input = pasteMode ? pasted : rows.map((row) =>
    rowHasValues(row) ? Array.from({ length: Math.max(2, row.length) }, (_, i) => row[i] ?? "").join("\t") : "",
  ).join("\n");
  const hasRows = Boolean(input.trim());
  const enteredCount = rows.filter(rowHasValues).length;
  const visibleColumns = productColumns.filter(({ index }) => showPacks || !packColumns.includes(index));
  const preview = useMemo(() => {
    if (kind !== "products" || !input.trim()) return { rows: [], error: "" };
    try {
      return {
        rows: parseBulkRows(kind, input).map(({ number, cells }) => {
          try {
            return { number, name: cells[0] || `Row ${number}`, product: bulkProduct(cells), issue: "" };
          } catch (failure) {
            return { number, name: cells[0] || `Row ${number}`, product: null,
              issue: failure instanceof Error ? failure.message : "Check this product." };
          }
        }),
        error: "",
      };
    } catch (failure) {
      return { rows: [], error: failure instanceof Error ? failure.message : "Check the pasted rows." };
    }
  }, [kind, input]);
  const completeRows = preview.rows.filter((row) => row.product).length;
  const openingCost = preview.rows.reduce((total, row) =>
    total + (row.product ? (row.product.openingStock ?? 0) * row.product.costPrice : 0), 0);

  useEffect(() => {
    if (activeRow === null || !window.matchMedia("(min-width: 1280px)").matches) return;
    document.getElementById(`bulk-preview-row-${activeRow}`)?.scrollIntoView({ block: "nearest" });
  }, [activeRow, preview.rows.length]);

  function focusRow(index: number) {
    const row = document.getElementById(`bulk-product-row-${index}`);
    row?.scrollIntoView({ block: "nearest", inline: "nearest" });
    row?.querySelector<HTMLInputElement>("input")?.focus();
  }

  function addRow() {
    if (savingRef.current) return;
    let nextIndex: number | null = null;
    draft.set("rows", (current) => {
      if (current.length >= BULK_ENTRY_LIMIT) return current;
      nextIndex = current.length;
      return [...current, [""]];
    });
    if (nextIndex !== null) requestAnimationFrame(() => focusRow(nextIndex!));
  }

  function moveCell(event: KeyboardEvent<HTMLInputElement>, rowIndex: number) {
    if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (event.repeat) return;
    const row = document.getElementById(`bulk-product-row-${rowIndex}`);
    const fields = Array.from(row?.querySelectorAll<HTMLInputElement>("input:not(:disabled)") ?? []);
    const index = fields.indexOf(event.currentTarget);
    const next = fields[index + (event.shiftKey ? -1 : 1)];
    if (next) { next.focus(); next.select(); return; }
    const nextRow = rowIndex + (event.shiftKey ? -1 : 1);
    if (nextRow >= 0 && nextRow < rows.length) {
      const targetRow = document.getElementById(`bulk-product-row-${nextRow}`);
      const targets = targetRow?.querySelectorAll<HTMLInputElement>("input:not(:disabled)");
      const target = event.shiftKey ? targets?.[targets.length - 1] : targets?.[0];
      target?.focus();
      target?.select();
    } else if (!event.shiftKey && rowHasValues(rows[rowIndex])) addRow();
  }

  function workspaceShortcut(event: KeyboardEvent<HTMLFormElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.key !== "Enter") return;
    if (event.ctrlKey || event.metaKey) {
      if (document.querySelector('[role="listbox"]')) return;
      event.preventDefault();
      if (!event.repeat && !savingRef.current) event.currentTarget.requestSubmit();
      return;
    }
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.getAttribute("role") === "combobox") return;
    event.preventDefault();
    if (event.repeat) return;
    const fields = Array.from(target.closest("fieldset")?.querySelectorAll<HTMLInputElement>("input:not(:disabled)") ?? []);
    const next = fields[fields.indexOf(target) + (event.shiftKey ? -1 : 1)];
    if (next) { next.focus(); next.select(); }
    else if (activeRow !== null) focusRow(activeRow);
  }

  function updateCell(rowIndex: number, index: number, value: string) {
    draft.set("rows", (current) => current.map((row, i) => {
      if (i !== rowIndex) return row;
      const next = Array.from({ length: Math.max(row.length, index + 1) }, (_, i) => row[i] ?? "");
      if (kind === "products" && row[3] === undefined && index !== 3) next[3] = "packet";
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
      requestAnimationFrame(() => focusRow(index));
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
    if (savingRef.current || !hasRows) return;
    savingRef.current = true;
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
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      {!controlled && <Button variant="outline" onClick={() => setOpen(true)}>Bulk add {kind}</Button>}
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent glance="workspace" showCloseButton={!saving}>
          <form onSubmit={save} onKeyDown={workspaceShortcut} className="bulk-entry-workspace" data-kind={kind}>
            <DialogHeader className="bulk-entry-header">
              <DialogTitle>{kind === "products" ? "Add multiple products" : "Bulk add customers"}</DialogTitle>
              <DialogDescription>
                {kind === "products" ? "Enter the name, buy price, and at least one selling price. Opening stock and pack details are optional." : "Paste names, phone numbers and addresses."}
              </DialogDescription>
            </DialogHeader>
            <div className="bulk-entry-body">
            <div className="bulk-entry-editor space-y-4" onFocusCapture={(event) => {
              const row = (event.target as HTMLElement).closest<HTMLElement>("[data-bulk-row]");
              if (row) setActiveRow(Number(row.dataset.bulkRow));
            }}>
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
                      Set the smallest pack you record, such as a packet or box. A larger carton can contain several of those packs. Prices are for the full pack shown.
                    </InfoTip>
                  </div>
                  {showPacks && <p id="bulk-pack-guide" className="rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-xs text-ink-muted">
                    <strong className="text-ink">Sell / larger pack</strong> is the total for one full carton or box. Leave it blank to calculate from the stock pack price and quantity.
                  </p>}
                  <p id="bulk-stock-unit-guide" className="text-xs text-ink-muted">Stock pack is the smallest pack you record, such as a packet or box. Cost and selling price are for one of these packs.</p>
                  <div className="md:overflow-x-auto md:rounded-xl md:border md:border-border" tabIndex={0} role="region" aria-label="Product entry table">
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
                          const baseUnit = row[3]?.trim() || "packet";
                          const openingUnits = Number(row[6]) * Number(row[8]);
                          return (
                            <Fragment key={rowIndex}>
                            <tr data-bulk-row={rowIndex} id={`bulk-product-row-${rowIndex}`} className={`grid grid-cols-2 gap-x-2 rounded-xl border border-border p-2 md:table-row md:border-0 md:p-0 ${errorRow === rowIndex ? "bg-status-danger-bg" : "even:bg-surface-muted/40"}`}>
                              <th scope="row" className="col-span-2 px-2 py-1.5 font-medium md:border-t md:border-border"><span className="md:hidden">Product </span>{rowIndex + 1}</th>
                              {visibleColumns.map(({ index, label, example }) => (
                                <td key={index} className={`min-w-0 p-1.5 md:border-t md:border-l md:border-border ${index === 0 || index === 6 ? "col-span-2" : ""}`}>
                                  <span aria-hidden="true" className="mb-1 block text-xs font-medium md:hidden">{label}</span>
                                  {index === 3 ? (
                                    <ChoiceInput id={`bulk-stock-unit-${rowIndex}`} label={`Row ${rowIndex + 1}, Stock pack`}
                                      value={row[3] ?? "packet"} options={[...new Set([...BASE_UNITS, ...units])]}
                                      aria-describedby="bulk-stock-unit-guide" disabled={saving} onChange={(value) => updateCell(rowIndex, 3, value)} />
                                  ) : index === 7 ? (
                                    <ChoiceInput id={`bulk-pack-${rowIndex}`} label={`Row ${rowIndex + 1}, Pack type`}
                                      value={row[7] ?? ""} options={[...new Set([...PACK_NAMES, ...packs, ...rows.flatMap((item, i) => i !== rowIndex && item[7] ? [item[7]] : [])])]}
                                      placeholder="Carton" disabled={saving} onChange={(value) => updateCell(rowIndex, 7, value)} />
                                  ) : (
                                    <div className={index === 0 ? "relative" : index === 6 ? "flex items-center gap-1" : undefined}>
                                      <Input aria-label={`Row ${rowIndex + 1}, ${label}`}
                                        onKeyDown={(event) => moveCell(event, rowIndex)}
                                        autoFocus={!draft.saved && rowIndex === 0 && index === 0}
                                        aria-describedby={errorRow === rowIndex && index === 0 ? `bulk-row-error-${rowIndex}` : index === 9 && showPacks ? "bulk-pack-guide" : undefined}
                                        data-after-choice={index === 8 ? `bulk-pack-${rowIndex}` : index === 4 ? `bulk-stock-unit-${rowIndex}` : undefined}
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
                                  {index === 9 && Number(row[8]) >= 2 && Number(row[9] || calculated) > 0 && Number.isFinite(Number(row[9] || calculated)) && (
                                    <p className="mt-1 text-xs text-ink-muted">{formatNPR(Number(row[9] || calculated) / Number(row[8]))} / {baseUnit}</p>
                                  )}
                                  {index === 6 && stockInPacks && row[6]?.trim() && Number(row[8]) >= 2 && Number.isSafeInteger(openingUnits) && openingUnits >= 0 && (
                                    <p className="mt-1 text-xs text-ink-muted">{openingUnits} {baseUnit} total</p>
                                  )}
                                  {index === 0 && errorRow === rowIndex && (
                                    <p id={`bulk-row-error-${rowIndex}`} className="mt-1 text-xs text-danger" role="alert">{error.replace(/^Row \d+: /, "")}</p>
                                  )}
                                </td>
                              ))}
                              <td className="col-span-2 p-1 md:border-t md:border-l md:border-border">
                                <div className="flex">
                                  <Button type="button" variant="ghost" size="icon-sm" disabled={saving} aria-label={`More details for row ${rowIndex + 1}`}
                                    aria-expanded={detailRow === rowIndex} aria-controls={detailRow === rowIndex ? "bulk-product-details" : undefined} onClick={() => {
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
                            {detailRow === rowIndex && (
                              <tr data-bulk-row={rowIndex} className="block md:table-row">
                              <td colSpan={visibleColumns.length + 2} className="block p-3 md:table-cell md:border-t md:border-border">
                              <fieldset id="bulk-product-details" disabled={saving} className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3 sm:grid-cols-3">
                                <legend className="px-1 text-sm font-semibold">More details for row {rowIndex + 1}</legend>
                                {[[1, "Category"], [2, "Barcode"]].map(([index, label]) => {
                                  const i = Number(index);
                                  const id = `bulk-detail-${i}`;
                                  return (
                                    <FormField key={i} htmlFor={id} label={label} >
                                      {i === 1 ? (
                                        <ChoiceInput id={id} value={row[i] ?? ""}
                                          options={categories}
                                          onChange={(value) => updateCell(rowIndex, i, value)} />
                                      ) : <Input id={id} value={row[i] ?? ""}
                                        onChange={(event) => updateCell(rowIndex, i, event.target.value)} />}
                                    </FormField>
                                  );
                                })}
                              </fieldset>
                              </td>
                              </tr>
                            )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" variant="outline" disabled={saving || rows.length >= BULK_ENTRY_LIMIT} onClick={addRow}><Plus /> Add row</Button>
                    <span className="text-sm text-ink-muted">{enteredCount} of {BULK_ENTRY_LIMIT} rows filled</span>
                  </div>
                </>
              )}
              {error && (pasteMode || errorRow === null || !rows[errorRow]) && <p className="text-sm text-danger" role="alert">{error}</p>}
            </div>
            {kind === "products" && (
              <aside aria-label="Product preview" className="bulk-entry-preview space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4">
                <div>
                  <h3 className="font-heading text-base font-bold">Product preview</h3>
                  <p className="mt-1 text-xs text-ink-muted">See the stock and prices that will be saved as you type.</p>
                </div>
                <p role="status" className="text-sm font-semibold text-ink">
                  {completeRows} complete · {preview.rows.length - completeRows} need details
                </p>
                {completeRows > 0 && <div className="rounded-xl border border-border bg-surface p-3 text-sm">
                  <p className="text-xs text-ink-muted">Opening stock cost · complete rows</p>
                  <p className="mt-1 font-mono font-semibold">{formatNPR(openingCost)}</p>
                </div>}
                {preview.error && <p className="text-sm text-ink-muted">{preview.error}</p>}
                {!preview.rows.length && !preview.error && <p className="text-sm text-ink-muted">Enter a product, or paste rows from a spreadsheet, to see its preview here.</p>}
                <ul className="space-y-3">
                  {preview.rows.map(({ number, name, product, issue }) => (
                    <li key={number} id={`bulk-preview-row-${number - 1}`} data-active={activeRow === number - 1 || undefined} className="bulk-preview-row space-y-2 rounded-xl border border-border bg-surface p-3 text-sm">
                      <button type="button" disabled={saving || pasteMode} onClick={() => focusRow(number - 1)}
                        aria-label={`Edit row ${number}: ${name}`}
                        className="block min-h-10 w-full rounded-lg text-left font-semibold [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:hover:text-brand-ink">
                        <span className="mr-1.5 text-xs text-ink-muted">{number}.</span>{name}
                      </button>
                      {product ? (
                        <dl className="space-y-1 text-xs">
                          <div className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">Opening stock</dt><dd className="font-semibold">{formatQuantity(product.openingStock ?? 0)} {product.baseUnit}</dd></div>
                          <div className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">Cost / {product.baseUnit}</dt><dd>{formatNPR(product.costPrice)}</dd></div>
                          {product.retailPrice > 0 && <div className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">Sell / {product.baseUnit}</dt><dd className="font-semibold">{formatNPR(product.retailPrice)}</dd></div>}
                          {product.units?.map((unit, index) => (
                            <div key={index} className="border-t border-border pt-1 text-ink-muted">
                              {unit.name} · {formatQuantity(unit.factor)} {product.baseUnit}
                              {unit.retailPrice != null && <p className="font-semibold text-ink">Selling · {formatNPR(unit.retailPrice)}</p>}
                              {unit.wholesalePrice != null && <p className="font-semibold text-ink">Selling · {formatNPR(unit.wholesalePrice)}</p>}
                            </div>
                          ))}
                        </dl>
                      ) : <p className="text-xs text-ink-muted">{issue}</p>}
                    </li>
                  ))}
                </ul>
              </aside>
            )}
            </div>
            <DialogFooter className="bulk-entry-footer" showCloseButton={!saving}>
              {kind === "products" && <Button type="button" variant="ghost" disabled={saving} onClick={() => { setPasteMode(!pasteMode); setPasteReview(null); setError(""); setErrorRow(null); }}>
                {pasteMode ? "Back to table" : pasted.trim() ? "Open pasted draft" : "Paste from spreadsheet"}
              </Button>}
              {kind === "products" && !pasteMode && <span className="hidden self-center text-xs text-ink-muted lg:mr-auto lg:block">Enter: next field · Shift+Enter: previous · Ctrl/⌘+Enter: save</span>}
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
