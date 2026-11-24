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
import { useLanguage } from "@/components/language";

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
const productColumns = (t: (en: string, ne: string) => string) => [
  { index: 0, label: t("Product", "सामान"), example: "KitKat", width: "min-w-44" },
  { index: 3, label: t("Stock pack", "स्टक प्याक"), example: "packet", width: "min-w-24" },
  { index: 4, label: t("Cost / stock pack (Rs.)", "लागत / स्टक प्याक (रु.)"), example: "35", width: "min-w-20" },
  { index: 5, label: t("Sell / stock pack (Rs.)", "बिक्री / स्टक प्याक (रु.)"), example: "50", width: "min-w-20" },
  { index: 7, label: t("Pack type", "प्याक प्रकार"), example: "Carton", width: "min-w-28" },
  { index: 8, label: t("Units per pack", "प्रति प्याक इकाइ"), example: "24", width: "min-w-20" },
  { index: 9, label: t("Sell / larger pack (Rs.)", "बिक्री / ठूलो प्याक (रु.)"), example: "", width: "min-w-20" },
  { index: 6, label: t("Opening stock", "सुरुको स्टक"), example: "120", width: "min-w-36" },
];

export function BulkEntryDialog({ kind, controlled, categories = [], units = [], packs = [] }: {
  kind: BulkEntryKind;
  categories?: string[];
  units?: string[];
  packs?: string[];
  controlled?: { open: boolean; setOpen: (open: boolean) => void };
}) {
  const router = useRouter();
  const { t } = useLanguage();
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
  const columns = useMemo(() => productColumns(t), [t]);
  const visibleColumns = columns.filter(({ index }) => showPacks || !packColumns.includes(index));
  const preview = useMemo(() => {
    if (kind !== "products" || !input.trim()) return { rows: [], error: "" };
    try {
      return {
        rows: parseBulkRows(kind, input).map(({ number, cells }) => {
          try {
            return { number, name: cells[0] || t(`Row ${number}`, `पंक्ति ${number}`), product: bulkProduct(cells), issue: "" };
          } catch (failure) {
            return { number, name: cells[0] || t(`Row ${number}`, `पंक्ति ${number}`), product: null,
              issue: failure instanceof Error ? failure.message : t("Check this product.", "यो सामान जाँच्नुहोस्।") };
          }
        }),
        error: "",
      };
    } catch (failure) {
      return { rows: [], error: failure instanceof Error ? failure.message : t("Check the pasted rows.", "टाँसिएका पंक्तिहरू जाँच्नुहोस्।") };
    }
  }, [kind, input, t]);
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
    const match = /^(?:Row|पंक्ति) (\d+):/.exec(message);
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
        throw new Error(t(`The table can hold ${BULK_ENTRY_LIMIT} products. Save the current table before moving in this batch.`, `तालिकामा ${BULK_ENTRY_LIMIT} सामान मात्र राख्न सकिन्छ। यो ब्याच सार्नुअघि हालको तालिका सुरक्षित गर्नुहोस्।`));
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
      showError(failure instanceof Error ? failure.message : t("Couldn’t read the pasted rows.", "टाँसिएका पंक्तिहरू पढ्न सकिएन।"));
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
            showError(`${t(`Row ${row.number}`, `पंक्ति ${row.number}`)}: ${failure instanceof Error ? failure.message : t("Check this product.", "यो सामान जाँच्नुहोस्।")}`);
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
      toast.success(kind === "products"
        ? t(`Added ${result.data.count} products.`, `${result.data.count} सामान थपियो।`)
        : t(`Added ${result.data.count} customers.`, `${result.data.count} ग्राहक थपियो।`));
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
      showError(failure instanceof Error ? failure.message : t("Couldn’t confirm the save. Check the list before retrying.", "सुरक्षित भएको पुष्टि हुन सकेन। फेरि प्रयास गर्नुअघि सूची जाँच्नुहोस्।"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      {!controlled && <Button variant="outline" onClick={() => setOpen(true)}>{kind === "products" ? t("Bulk add products", "धेरै सामान थप्नुहोस्") : t("Bulk add customers", "धेरै ग्राहक थप्नुहोस्")}</Button>}
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent glance="workspace" showCloseButton={!saving}>
          <form onSubmit={save} onKeyDown={workspaceShortcut} className="bulk-entry-workspace" data-kind={kind}>
            <DialogHeader className="bulk-entry-header">
              <DialogTitle>{kind === "products" ? t("Add multiple products", "धेरै सामान थप्नुहोस्") : t("Bulk add customers", "धेरै ग्राहक थप्नुहोस्")}</DialogTitle>
              <DialogDescription>
                {kind === "products"
                  ? t("Enter the name, buy price, and at least one selling price. Opening stock and pack details are optional.", "नाम, खरिद मूल्य र कम्तीमा एक बिक्री मूल्य हाल्नुहोस्। सुरुको स्टक र प्याक विवरण वैकल्पिक हुन्।")
                  : t("Paste names, phone numbers and addresses.", "नाम, फोन नम्बर र ठेगाना टाँस्नुहोस्।")}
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
              }}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
              {pasteMode ? (
                <div className="space-y-2">
                  <p className="text-sm text-ink-muted">{bulkColumns[kind].join(" · ")}</p>
                  {kind === "products" && enteredCount > 0 && (
                    <p className="text-sm text-ink-muted">{enteredCount === 1 ? t("1 product row is still in the table.", "तालिकामा १ सामान पंक्ति अझै छ।") : t(`${enteredCount} product rows are still in the table.`, `तालिकामा ${enteredCount} सामान पंक्ति अझै छन्।`)}</p>
                  )}
                  <Textarea aria-label={kind === "products" ? t("Paste product rows", "सामानका पंक्ति टाँस्नुहोस्") : t("Paste customer rows", "ग्राहकका पंक्ति टाँस्नुहोस्")} rows={6} maxLength={100_000} disabled={saving} value={pasted}
                    placeholder={kind === "customers" ? "Example Customer\t9800000000\tExample address" : "KitKat\tSnacks\t\tpcs\t35\t50\t120\tCarton\t24\t1100"}
                    onChange={(event) => { draft.set("pasted", event.target.value); setPasteReview(null); setError(""); }} />
                  {kind === "products" && <Button type="button" variant="outline" size="sm" disabled={saving || !hasRows} onClick={movePasteToTable}>
                    {enteredCount ? t("Add pasted rows to table", "टाँसिएका पंक्ति तालिकामा थप्नुहोस्") : t("Edit pasted rows in table", "टाँसिएका पंक्ति तालिकामा सम्पादन गर्नुहोस्")}
                  </Button>}
                  {pasteReview && (
                    <>
                      <p className="text-sm">{t(`${pasteReview.length} rows ready to save.`, `${pasteReview.length} पंक्ति सुरक्षित गर्न तयार।`)}</p>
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
                      onClick={() => setShowPacks(!showPacks)}>{showPacks ? t("Hide pack fields", "प्याक फिल्ड लुकाउनुहोस्") : t("Add carton or pack details", "कार्टुन वा प्याक विवरण थप्नुहोस्")}</Button>
                    <InfoTip label={t("How pack prices work", "प्याक मूल्य कसरी काम गर्छ")}>
                      {t("Set the smallest pack you record, such as a packet or box. A larger carton can contain several of those packs. Prices are for the full pack shown.", "तपाईंले रेकर्ड गर्ने सबैभन्दा सानो प्याक राख्नुहोस्, जस्तै प्याकेट वा बक्स। ठूलो कार्टुनमा त्यस्ता धेरै प्याक हुन सक्छन्। मूल्य देखाइएको पूरै प्याकको हो।")}
                    </InfoTip>
                  </div>
                  {showPacks && <p id="bulk-pack-guide" className="rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-xs text-ink-muted">
                    <strong className="text-ink">{t("Sell / larger pack", "बिक्री / ठूलो प्याक")}</strong> {t("is the total for one full carton or box. Leave it blank to calculate from the stock pack price and quantity.", "एक पूरा कार्टुन वा बक्सको कुल हो। स्टक प्याकको मूल्य र मात्राबाट गणना गर्न यसलाई खाली छोड्नुहोस्।")}
                  </p>}
                  <p id="bulk-stock-unit-guide" className="text-xs text-ink-muted">{t("Stock pack is the smallest pack you record, such as a packet or box. Cost and selling price are for one of these packs.", "स्टक प्याक भनेको तपाईंले रेकर्ड गर्ने सबैभन्दा सानो प्याक हो, जस्तै प्याकेट वा बक्स। लागत र बिक्री मूल्य यीमध्ये एक प्याकको हो।")}</p>
                  <div className="md:overflow-x-auto md:rounded-xl md:border md:border-border" tabIndex={0} role="region" aria-label={t("Product entry table", "सामान प्रविष्टि तालिका")}>
                    <table className="block w-full text-left text-sm md:table md:min-w-[44rem] md:border-collapse">
                      <thead className="hidden bg-surface-muted text-ink md:sticky md:top-0 md:z-10 md:table-header-group">
                        <tr>
                          <th scope="col" className="px-2 py-2">#</th>
                          {visibleColumns.map(({ index, label, width }) => (
                            <th key={index} scope="col" className={`border-l border-border px-2 py-2 font-semibold ${width}`}>{label}</th>
                          ))}
                          <th scope="col" className="border-l border-border px-2 py-2"><span className="sr-only">{t("Row actions", "पंक्ति कार्यहरू")}</span></th>
                        </tr>
                      </thead>
                      <tbody className="grid gap-3 md:table-row-group">
                        {rows.map((row, rowIndex) => {
                          const calculated = Number(row[5]) * Number(row[8]);
                          const packLabel = row[7]?.trim() || t("Carton", "कार्टुन");
                          const stockInPacks = row[12] === "pack";
                          const baseUnit = row[3]?.trim() || t("packet", "प्याकेट");
                          const openingUnits = Number(row[6]) * Number(row[8]);
                          return (
                            <Fragment key={rowIndex}>
                            <tr data-bulk-row={rowIndex} id={`bulk-product-row-${rowIndex}`} className={`grid grid-cols-2 gap-x-2 rounded-xl border border-border p-2 md:table-row md:border-0 md:p-0 ${errorRow === rowIndex ? "bg-status-danger-bg" : "even:bg-surface-muted/40"}`}>
                              <th scope="row" className="col-span-2 px-2 py-1.5 font-medium md:border-t md:border-border"><span className="md:hidden">{t("Product ", "सामान ")}</span>{rowIndex + 1}</th>
                              {visibleColumns.map(({ index, label, example }) => (
                                <td key={index} className={`min-w-0 p-1.5 md:border-t md:border-l md:border-border ${index === 0 || index === 6 ? "col-span-2" : ""}`}>
                                  <span aria-hidden="true" className="mb-1 block text-xs font-medium md:hidden">{label}</span>
                                  {index === 3 ? (
                                    <ChoiceInput id={`bulk-stock-unit-${rowIndex}`} label={t(`Row ${rowIndex + 1}, Stock pack`, `पंक्ति ${rowIndex + 1}, स्टक प्याक`)}
                                      value={row[3] ?? "packet"} options={[...new Set([...BASE_UNITS, ...units])]}
                                      aria-describedby="bulk-stock-unit-guide" disabled={saving} onChange={(value) => updateCell(rowIndex, 3, value)} />
                                  ) : index === 7 ? (
                                    <ChoiceInput id={`bulk-pack-${rowIndex}`} label={t(`Row ${rowIndex + 1}, Pack type`, `पंक्ति ${rowIndex + 1}, प्याक प्रकार`)}
                                      value={row[7] ?? ""} options={[...new Set([...PACK_NAMES, ...packs, ...rows.flatMap((item, i) => i !== rowIndex && item[7] ? [item[7]] : [])])]}
                                      placeholder={t("Carton", "कार्टुन")} disabled={saving} onChange={(value) => updateCell(rowIndex, 7, value)} />
                                  ) : (
                                    <div className={index === 0 ? "relative" : index === 6 ? "flex items-center gap-1" : undefined}>
                                      <Input aria-label={t(`Row ${rowIndex + 1}, ${label}`, `पंक्ति ${rowIndex + 1}, ${label}`)}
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
                                          <SelectTrigger aria-label={t(`Row ${rowIndex + 1}, Stock unit`, `पंक्ति ${rowIndex + 1}, स्टक इकाइ`)} className="max-w-24 shrink-0">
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
                                        aria-label={t(`Scan barcode for row ${rowIndex + 1}`, `पंक्ति ${rowIndex + 1} को बारकोड स्क्यान गर्नुहोस्`)} title={row[2] ? t(`Barcode: ${row[2]}`, `बारकोड: ${row[2]}`) : t("Scan barcode", "बारकोड स्क्यान गर्नुहोस्")}
                                        onClick={() => setScanRow(rowIndex)}><Camera /></Button>}
                                    </div>
                                  )}
                                  {index === 9 && Number(row[8]) >= 2 && Number(row[9] || calculated) > 0 && Number.isFinite(Number(row[9] || calculated)) && (
                                    <p className="mt-1 text-xs text-ink-muted">{formatNPR(Number(row[9] || calculated) / Number(row[8]))} / {baseUnit}</p>
                                  )}
                                  {index === 6 && stockInPacks && row[6]?.trim() && Number(row[8]) >= 2 && Number.isSafeInteger(openingUnits) && openingUnits >= 0 && (
                                    <p className="mt-1 text-xs text-ink-muted">{t(`${openingUnits} ${baseUnit} total`, `जम्मा ${openingUnits} ${baseUnit}`)}</p>
                                  )}
                                  {index === 0 && errorRow === rowIndex && (
                                    <p id={`bulk-row-error-${rowIndex}`} className="mt-1 text-xs text-danger" role="alert">{error.replace(/^(?:Row|पंक्ति) \d+: /, "")}</p>
                                  )}
                                </td>
                              ))}
                              <td className="col-span-2 p-1 md:border-t md:border-l md:border-border">
                                <div className="flex">
                                  <Button type="button" variant="ghost" size="icon-sm" disabled={saving} aria-label={t(`More details for row ${rowIndex + 1}`, `पंक्ति ${rowIndex + 1} का थप विवरण`)}
                                    aria-expanded={detailRow === rowIndex} aria-controls={detailRow === rowIndex ? "bulk-product-details" : undefined} onClick={() => {
                                      setDetailRow(detailRow === rowIndex ? null : rowIndex);
                                      if (detailRow !== rowIndex) {
                                        requestAnimationFrame(() => document.getElementById("bulk-product-details")?.scrollIntoView({ block: "nearest" }));
                                      }
                                    }}><Ellipsis /></Button>
                                  {rows.length > 1 && <Button type="button" variant="ghost" size="icon-sm" disabled={saving} aria-label={t(`Remove row ${rowIndex + 1}`, `पंक्ति ${rowIndex + 1} हटाउनुहोस्`)}
                                    onClick={() => { draft.set("rows", rows.filter((_, i) => i !== rowIndex)); setDetailRow(null); setError(""); setErrorRow(null); }}><Trash2 /></Button>}
                                </div>
                              </td>
                            </tr>
                            {detailRow === rowIndex && (
                              <tr data-bulk-row={rowIndex} className="block md:table-row">
                              <td colSpan={visibleColumns.length + 2} className="block p-3 md:table-cell md:border-t md:border-border">
                              <fieldset id="bulk-product-details" disabled={saving} className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3 sm:grid-cols-3">
                                <legend className="px-1 text-sm font-semibold">{t(`More details for row ${rowIndex + 1}`, `पंक्ति ${rowIndex + 1} का थप विवरण`)}</legend>
                                {[[1, t("Category", "श्रेणी")], [2, t("Barcode", "बारकोड")]].map(([index, label]) => {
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
                    <Button type="button" variant="outline" disabled={saving || rows.length >= BULK_ENTRY_LIMIT} onClick={addRow}><Plus /> {t("Add row", "पंक्ति थप्नुहोस्")}</Button>
                    <span className="text-sm text-ink-muted">{t(`${enteredCount} of ${BULK_ENTRY_LIMIT} rows filled`, `${BULK_ENTRY_LIMIT} मध्ये ${enteredCount} पंक्ति भरियो`)}</span>
                  </div>
                </>
              )}
              {error && (pasteMode || errorRow === null || !rows[errorRow]) && <p className="text-sm text-danger" role="alert">{error}</p>}
            </div>
            {kind === "products" && (
              <aside aria-label={t("Product preview", "सामान पूर्वावलोकन")} className="bulk-entry-preview space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4">
                <div>
                  <h3 className="font-heading text-base font-bold">{t("Product preview", "सामान पूर्वावलोकन")}</h3>
                  <p className="mt-1 text-xs text-ink-muted">{t("See the stock and prices that will be saved as you type.", "टाइप गर्दै जाँदा सुरक्षित हुने स्टक र मूल्य देख्नुहोस्।")}</p>
                </div>
                <p role="status" className="text-sm font-semibold text-ink">
                  {t(`${completeRows} complete · ${preview.rows.length - completeRows} need details`, `${completeRows} पूरा · ${preview.rows.length - completeRows} मा विवरण चाहिन्छ`)}
                </p>
                {completeRows > 0 && <div className="rounded-xl border border-border bg-surface p-3 text-sm">
                  <p className="text-xs text-ink-muted">{t("Opening stock cost · complete rows", "सुरुको स्टक लागत · पूरा पंक्ति")}</p>
                  <p className="mt-1 font-mono font-semibold">{formatNPR(openingCost)}</p>
                </div>}
                {preview.error && <p className="text-sm text-ink-muted">{preview.error}</p>}
                {!preview.rows.length && !preview.error && <p className="text-sm text-ink-muted">{t("Enter a product, or paste rows from a spreadsheet, to see its preview here.", "पूर्वावलोकन हेर्न सामान हाल्नुहोस् वा स्प्रेडसिटबाट पंक्ति टाँस्नुहोस्।")}</p>}
                <ul className="space-y-3">
                  {preview.rows.map(({ number, name, product, issue }) => (
                    <li key={number} id={`bulk-preview-row-${number - 1}`} data-active={activeRow === number - 1 || undefined} className="bulk-preview-row space-y-2 rounded-xl border border-border bg-surface p-3 text-sm">
                      <button type="button" disabled={saving || pasteMode} onClick={() => focusRow(number - 1)}
                        aria-label={t(`Edit row ${number}: ${name}`, `पंक्ति ${number} सम्पादन गर्नुहोस्: ${name}`)}
                        className="block min-h-10 w-full rounded-lg text-left font-semibold [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:hover:text-brand-ink">
                        <span className="mr-1.5 text-xs text-ink-muted">{number}.</span>{name}
                      </button>
                      {product ? (
                        <dl className="space-y-1 text-xs">
                          <div className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">{t("Opening stock", "सुरुको स्टक")}</dt><dd className="font-semibold">{formatQuantity(product.openingStock ?? 0)} {product.baseUnit}</dd></div>
                          <div className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">{t(`Cost / ${product.baseUnit}`, `लागत / ${product.baseUnit}`)}</dt><dd>{formatNPR(product.costPrice)}</dd></div>
                          {product.retailPrice > 0 && <div className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">{t(`Sell / ${product.baseUnit}`, `बिक्री / ${product.baseUnit}`)}</dt><dd className="font-semibold">{formatNPR(product.retailPrice)}</dd></div>}
                          {product.units?.map((unit, index) => (
                            <div key={index} className="border-t border-border pt-1 text-ink-muted">
                              {unit.name} · {formatQuantity(unit.factor)} {product.baseUnit}
                              {unit.retailPrice != null && <p className="font-semibold text-ink">{t("Selling", "बिक्री")} · {formatNPR(unit.retailPrice)}</p>}
                              {unit.wholesalePrice != null && <p className="font-semibold text-ink">{t("Selling", "बिक्री")} · {formatNPR(unit.wholesalePrice)}</p>}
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
                {pasteMode ? t("Back to table", "तालिकामा फर्कनुहोस्") : pasted.trim() ? t("Open pasted draft", "टाँसिएको मस्यौदा खोल्नुहोस्") : t("Paste from spreadsheet", "स्प्रेडसिटबाट टाँस्नुहोस्")}
              </Button>}
              {kind === "products" && !pasteMode && <span className="hidden self-center text-xs text-ink-muted lg:mr-auto lg:block">{t("Enter: next field · Shift+Enter: previous · Ctrl/⌘+Enter: save", "Enter: अर्को फिल्ड · Shift+Enter: अघिल्लो · Ctrl/⌘+Enter: सुरक्षित")}</span>}
              <Button type="submit" aria-busy={saving} disabled={saving || !hasRows}>{saving ? t("Saving…", "सुरक्षित हुँदैछ…") : pasteMode && !pasteReview ? t("Review rows", "पंक्ति समीक्षा गर्नुहोस्") : kind === "products" ? t("Save products", "सामान सुरक्षित गर्नुहोस्") : t("Save customers", "ग्राहक सुरक्षित गर्नुहोस्")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {scanRow !== null && (
        <ScanDialog open onOpenChange={(next) => { if (!next) setScanRow(null); }} onDetected={(code) => {
          updateCell(scanRow, 2, code);
          setScanRow(null);
          toast.success(t(`Barcode added to row ${scanRow + 1}.`, `पंक्ति ${scanRow + 1} मा बारकोड थपियो।`));
        }} />
      )}
    </>
  );
}
