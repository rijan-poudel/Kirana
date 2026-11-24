"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CircleCheck, CircleAlert, ImageIcon, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/utils";
import type { BooksAction } from "@/components/use-books-action";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useLanguage } from "@/components/language";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { attachBillPhoto, previewBillNumber, removeBillPhoto, saveBill, updateBill } from "@/actions/bill-actions";
import { compressBillPhoto } from "@/lib/image-compress";
import { calendarDateKey } from "@/lib/calendar-date";
import { formatNPR } from "@/lib/format";
import { fiscalYearForBs, type VatQrFields } from "@/lib/vat-qr";
import type { BillData, BillInput } from "@/lib/types";

type FormState = {
  vendorName: string;
  vendorPan: string;
  vendorBillNo: string;
  isVatBill: boolean;
  billDateBs: string;
  billDateAd: string; // yyyy-mm-dd for the date input
  taxable: string;
  vat: string;
  total: string;
  note: string;
};

/**
 * The one human checkpoint in the QR flow: the scan pre-fills everything it
 * could read deterministically, the shopkeeper glances, fixes, saves. Also
 * serves as the manual entry form for plain (non-QR) bills and as the editor.
 */
export default function BillReviewDialog({
  open,
  onOpenChange,
  mode,
  bill,
  initialFields,
  rawPayload: capturedPayload,
  photoFile,
  vendors,
  run,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  bill: BillData | null;
  initialFields: VatQrFields | null;
  rawPayload: string | null;
  photoFile: File | null;
  vendors: string[];
  run: BooksAction;
}) {
  const { t } = useLanguage();
  function initialForm(): FormState {
    if (mode === "edit" && bill) {
      return {
        vendorName: bill.vendorName,
        vendorPan: bill.vendorPan ?? "",
        vendorBillNo: bill.vendorBillNo ?? "",
        isVatBill: bill.isVatBill,
        billDateBs: bill.billDateBs ?? "",
        billDateAd: bill.billDateAd ? calendarDateKey(bill.billDateAd) : "",
        taxable: bill.isVatBill ? String(bill.taxableAmount) : "",
        vat: bill.isVatBill ? String(bill.vatAmount) : "",
        total: String(bill.totalAmount),
        note: bill.note ?? "",
      };
    }
    if (initialFields) {
      return {
        ...emptyForm(),
        vendorName: initialFields.vendorName ?? "",
        vendorPan: initialFields.vendorPan ?? "",
        vendorBillNo: initialFields.billNumber ?? "",
        isVatBill: initialFields.vatAmount !== undefined || initialFields.taxableAmount !== undefined,
        billDateBs: initialFields.billDateBs ?? "",
        billDateAd: initialFields.billDateAd ?? "",
        taxable: initialFields.taxableAmount !== undefined ? String(initialFields.taxableAmount) : "",
        vat: initialFields.vatAmount !== undefined ? String(initialFields.vatAmount) : "",
        total: initialFields.totalAmount !== undefined ? String(initialFields.totalAmount) : "",
      };
    }
    return emptyForm();
  }
  const draft = useEntryDraft(`purchase-bill:${bill?.id ?? "new"}`, { form: initialForm(), rawPayload: capturedPayload });
  const { form, rawPayload } = draft.value;
  const { update } = draft;
  useEffect(() => {
    if (capturedPayload) update((current) => current);
  }, [capturedPayload, update]);
  const [capturedPhoto, setCapturedPhoto] = useState(photoFile);
  const [attachPhoto, setAttachPhoto] = useState(true);
  const [replacePhoto, setReplacePhoto] = useState<File | null>(null);
  const [wantsNewPhoto, setWantsNewPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [duplicate, setDuplicate] = useState<{ match: "pan" | "name"; vendorName: string; billNumber: string | null } | null>(null);
  const duplicateRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (duplicate) duplicateRef.current?.focus(); }, [duplicate]);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<string | null>(null);
  const formErrorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (formError && !errorField) formErrorRef.current?.focus(); }, [formError, errorField]);
  const [bsError, setBsError] = useState<string | null>(null);
  const [confirmPhoto, setConfirmPhoto] = useState(false);
  const [assignedNo, setAssignedNo] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const vendorInputRef = useRef<HTMLInputElement>(null);

  // Show which number this bill will be filed under before it is saved, so the
  // shopkeeper sees the assignment instead of having to trust it afterwards.
  useEffect(() => {
    if (!open || mode !== "create") {
      setAssignedNo(null);
      return;
    }
    let live = true;
    void previewBillNumber().then((r) => {
      if (live && r.ok) setAssignedNo(r.data);
    });
    return () => {
      live = false;
    };
  }, [open, mode]);


  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    update((current) => ({ ...current, form: { ...current.form, [key]: value } }));
    const ids: Partial<Record<keyof FormState, string>> = { vendorName: "bill-vendor", vendorPan: "bill-pan", billDateBs: "bill-bs", taxable: "bill-taxable", vat: "bill-vat", total: "bill-total" };
    if (ids[key] === errorField) { setErrorField(null); setFormError(null); }
  };

  function rejectField(message: string, id: string) {
    setFormError(message);
    setErrorField(id);
    requestAnimationFrame(() => document.getElementById(id)?.focus());
    return null;
  }

  function previewAmount(raw: string) {
    return raw.trim() && Number.isFinite(Number(raw)) && Number(raw) >= 0 ? formatNPR(Number(raw)) : "—";
  }

  const vatCheck = useMemo(() => {
    if (!form.isVatBill) return null;
    const taxable = Number(form.taxable);
    const vat = Number(form.vat);
    if (!Number.isFinite(taxable) || !Number.isFinite(vat) || taxable <= 0 || form.vat === "") return null;
    const expected = taxable * 0.13;
    const ok = Math.abs(expected - vat) <= Math.max(1, expected * 0.01);
    return { ok, message: ok ? `Checks out: 13% of ${formatNPR(taxable)} ≈ ${formatNPR(vat)}` : `13% of ${formatNPR(taxable)} is about ${formatNPR(expected)} — the bill says ${formatNPR(vat)}` };
  }, [form.isVatBill, form.taxable, form.vat]);

  const totalCheck = useMemo(() => {
    if (!form.isVatBill) return null;
    const taxable = Number(form.taxable);
    const vat = Number(form.vat);
    const total = Number(form.total);
    if (!Number.isFinite(taxable) || !Number.isFinite(vat) || !Number.isFinite(total) || form.taxable === "" || form.vat === "" || form.total === "") return null;
    const expected = taxable + vat;
    const ok = Math.abs(expected - total) <= Math.max(1, expected * 0.01);
    return { ok, message: ok ? `Total = taxable + VAT` : `Taxable + VAT is ${formatNPR(expected)}, but the total says ${formatNPR(total)}` };
  }, [form.isVatBill, form.taxable, form.vat, form.total]);

  const fyPreview = useMemo(() => {
    const match = form.billDateBs.trim().match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/);
    if (!match) return undefined;
    const bs = `${match[1]}.${match[2].padStart(2, "0")}.${match[3].padStart(2, "0")}`;
    return fiscalYearForBs(bs);
  }, [form.billDateBs]);

  function validate(): BillInput | null {
    if (!form.vendorName.trim()) {
      return rejectField("Who is the bill from? Enter the vendor name.", "bill-vendor");
    }
    const pan = form.vendorPan.trim();
    if (pan && !/^\d{6,12}$/.test(pan)) {
      return rejectField("A PAN is 9 digits — check the number printed on the bill.", "bill-pan");
    }
    if (bsError) {
      return rejectField(bsError, "bill-bs");
    }
    const taxable = form.isVatBill ? Number(form.taxable || 0) : 0;
    const vat = form.isVatBill ? Number(form.vat || 0) : 0;
    const total = Number(form.total || 0);
    for (const [label, value, raw] of [
      ["Taxable amount", taxable, form.taxable],
      ["VAT amount", vat, form.vat],
      ["Total amount", total, form.total],
    ] as const) {
      if (raw.trim() !== "" && (!Number.isFinite(value) || value < 0)) {
        return rejectField(`${label} must be a number, 0 or more.`, label === "Taxable amount" ? "bill-taxable" : label === "VAT amount" ? "bill-vat" : "bill-total");
      }
    }
    if (form.isVatBill && total <= 0 && taxable <= 0) {
      return rejectField("Enter at least the bill total (or taxable + VAT).", "bill-total");
    }
    // A plain kachcha bill with no amount at all used to save as a Rs. 0
    // record — silent junk in the purchase register.
    if (!form.isVatBill && total <= 0) {
      return rejectField("Enter the bill total — even a plain bill records what the shop paid.", "bill-total");
    }
    return {
      vendorName: form.vendorName.trim(),
      vendorPan: pan || null,
      vendorBillNo: form.vendorBillNo.trim() || null,
      billDateBs: form.billDateBs.trim() || null,
      billDateAd: form.billDateAd || null,
      taxableAmount: taxable,
      vatAmount: vat,
      totalAmount: total,
      isVatBill: form.isVatBill,
      note: form.note.trim() || null,
      rawPayload: mode === "create" ? rawPayload : null,
      source: mode === "create" && rawPayload ? "QR" : "MANUAL",
    };
  }

  async function handlePhotoFor(id: string, file: File | null) {
    if (!file) return;
    const compressed = await compressBillPhoto(file);
    const result = await attachBillPhoto(id, compressed.dataUrl);
    if (!result.ok) throw new Error(result.error);
  }

  async function handleSave(force = false, andAnother = false) {
    if (saving) return;
    setFormError(null);
    setErrorField(null);
    const input = validate();
    if (!input) return;
    setSaving(true);
    try {
      if (mode === "create") {
        const result = await saveBill(input, { allowDuplicate: force });
        if (!result.ok) {
          setFormError(result.error);
          return;
        }
        if (result.data.status === "duplicate") {
          setDuplicate({ match: result.data.match, vendorName: result.data.existing.vendorName, billNumber: result.data.existing.billNumber });
          return;
        }
        if (capturedPhoto && attachPhoto) {
          try {
            await handlePhotoFor(result.data.id, capturedPhoto);
          } catch (error) {
            toast.warning(t("Bill saved, but the photo failed.", "बिल सुरक्षित भयो, तर फोटो अपलोड भएन।"), { description: error instanceof Error ? error.message : undefined });
          }
        }
        draft.clear({ form: emptyForm(), rawPayload: null });
        if (andAnother) {
          setCapturedPhoto(null);
          toast.success(t(`Bill recorded as no. ${result.data.billNumber}. Ready for next bill.`, `बिल नं. ${result.data.billNumber} मा रेकर्ड भयो। अर्को बिलका लागि तयार।`));
          setDuplicate(null);
          setFormError(null);
          setBsError(null);
          setReplacePhoto(null);
          setWantsNewPhoto(false);
          void previewBillNumber().then((r) => {
            if (r.ok) setAssignedNo(r.data);
          });
          setTimeout(() => {
            vendorInputRef.current?.focus();
          }, 50);
        } else {
          toast.success(t(`Bill recorded as no. ${result.data.billNumber}.`, `बिल नं. ${result.data.billNumber} मा रेकर्ड भयो।`));
          onOpenChange(false);
        }
      } else {
        const billId = bill!.id;
        const result = await run(() => updateBill(billId, input), {
          what: t("Editing a purchase bill", "खरिद बिल सच्याउने"),
          onDone: async () => {
            try {
              if (replacePhoto) await handlePhotoFor(billId, replacePhoto);
            } catch (error) {
              toast.warning(t("Bill updated, but the photo failed.", "बिल अद्यावधिक भयो, तर फोटो अपलोड भएन।"), { description: errorMessage(error) });
            }
            draft.clear({ form: emptyForm(), rawPayload: null });
            toast.success(t("Bill updated.", "बिल अद्यावधिक भयो।"));
            onOpenChange(false);
          },
        });
        if (!result.ok) {
          if (result.code === "LOCKED") onOpenChange(false);
          else setFormError(result.error);
        }
      }
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleRemovePhoto() {
    if (!bill) return;
    // Two-tap confirm — the photo may be the only readable copy of the bill.
    if (!confirmPhoto) {
      setConfirmPhoto(true);
      return;
    }
    setConfirmPhoto(false);
    try {
      const result = await removeBillPhoto(bill.id);
      if (!result.ok) return toast.error(result.error);
      setWantsNewPhoto(false);
      setReplacePhoto(null);
      toast.success(t("Photo removed — the record stays.", "फोटो हटाइयो — रेकर्ड रहनेछ।"));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  function handleBsDate(value: string) {
    set("billDateBs", value);
    const trimmed = value.trim();
    if (!trimmed) {
      setBsError(null);
      return;
    }
    const match = trimmed.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/);
    if (!match) {
      setBsError("Use the date as printed, e.g. 2082.05.12.");
      return;
    }
    const year = Number(match[1]);
    if (year < 2000 || year > 2100) {
      setBsError("That year looks off — bills print Bikram Sambat years like 2082.");
      return;
    }
    setBsError(null);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent glance="workspace">
        <div className="product-entry-workspace">
        <DialogHeader className="bulk-entry-header">
          <DialogTitle>{mode === "edit" ? t("Edit bill", "बिल सच्याउनुहोस्") : rawPayload ? t("Check the scanned bill", "स्क्यान गरेको बिल जाँच्नुहोस्") : t("New bill", "नयाँ बिल")}</DialogTitle>
          <DialogDescription>
            {mode === "edit"
              ? "Correct anything the record got wrong — history stays honest."
              : rawPayload
                ? "Everything below was read from the QR's own data — confirm or fix it, then save."
                : "No QR? Type the details from the paper bill."}
          </DialogDescription>
        </DialogHeader>
        <div className="product-entry-body">
        <fieldset disabled={saving} className="product-entry-fields min-w-0 space-y-4 border-0 p-0">
        {draft.saved && <Button variant="outline" onClick={draft.resume}>Continue draft</Button>}

        {duplicate && (
          <div ref={duplicateRef} tabIndex={-1} className="rounded-xl border border-status-warning-border bg-status-warning-bg p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <p className="flex items-center gap-1.5 font-bold text-status-warning-text">
              <CircleAlert size={15} /> Already recorded?
            </p>
            <p className="mt-1 text-status-warning-text/90">
              {duplicate.vendorName}
              {duplicate.billNumber ? `’s bill ${duplicate.billNumber}` : "’s bill"} is already in the list.
              {duplicate.match === "pan"
                ? " The vendor PAN + bill number pair is recorded once only — this is the same physical bill."
                : " Saving again would keep two copies."}
            </p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
                Check the list
              </Button>
              {duplicate.match === "name" && (
                <Button size="sm" variant="secondary" onClick={() => void handleSave(true)} disabled={saving}>
                  Save anyway
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
          <FormField label={t("Vendor (bill from)", "बिक्रेता (बिल कसको)")} htmlFor="bill-vendor" error={errorField === "bill-vendor" ? formError : null}>
            <Input
              ref={vendorInputRef}
              id="bill-vendor"
              value={form.vendorName}
              onChange={(e) => set("vendorName", e.target.value)}
              list="vendor-name-options"
              placeholder={t("e.g. Nepal Distribution", "जस्तै नेपाल डिस्ट्रिब्युसन")}
              autoFocus={mode === "create" && !initialFields?.vendorName}
            />
            <datalist id="vendor-name-options">
              {vendors.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </FormField>

          <FormField label={t("Vendor PAN", "बिक्रेताको PAN")} htmlFor="bill-pan" error={errorField === "bill-pan" ? formError : null} hint={form.vendorPan ? undefined : t("9 digits, on the bill's header", "९ अंक, बिलको टाउकीमा")}>
            <Input
              id="bill-pan"
              value={form.vendorPan}
              onChange={(e) => set("vendorPan", e.target.value.replace(/[^\d]/g, "").slice(0, 12))}
              inputMode="numeric"
              placeholder="e.g. 301234567"
              className="font-mono"
            />
          </FormField>

          <FormField
            label={t("Bill no. on vendor's bill", "बिक्रेताको बिल नं.")}
            htmlFor="vendor-bill-no"
            hint={mode === "create" ? "Scanned from the QR when possible — optional otherwise." : undefined}
          >
            <Input
              id="vendor-bill-no"
              value={form.vendorBillNo}
              onChange={(e) => set("vendorBillNo", e.target.value)}
              placeholder="e.g. INV-0042"
              className="font-mono"
            />
          </FormField>

          <FormField
            label={t("Bill number", "हाम्रो बिल नं.")}
            htmlFor="bill-number"
            hint="Assigned automatically. Never repeats, even if the vendor's own numbers do."
          >
            <Input
              id="bill-number"
              readOnly
              tabIndex={-1}
              value={mode === "edit" && bill ? bill.billNumber : (assignedNo ?? "…")}
              className="cursor-not-allowed bg-muted font-mono text-muted-foreground"
            />
          </FormField>

          <FormField
            label={t("Bill date (as printed, BS)", "बिल मिति (छापिएको, बि.स.)")}
            htmlFor="bill-bs"
            error={errorField === "bill-bs" ? formError : bsError}
            hint={fyPreview ? `Fiscal year ${fyPreview}` : "Shrawan–Ashadh year, e.g. 2082.05.12"}
          >
            <Input
              id="bill-bs"
              value={form.billDateBs}
              onChange={(e) => handleBsDate(e.target.value)}
              placeholder="2082.05.12"
              className="font-mono"
            />
          </FormField>

          <FormField label={t("Date (AD, optional)", "मिति (ई.स., ऐच्छिक)")} htmlFor="bill-ad">
            <Input id="bill-ad" type="date" value={form.billDateAd} onChange={(e) => set("billDateAd", e.target.value)} />
          </FormField>

          <FormField label={t("Bill type", "बिलको प्रकार")} htmlFor="bill-type">
            <Select
              value={form.isVatBill ? "vat" : "plain"}
              items={{ vat: "VAT bill (with 13% VAT)", plain: "Plain bill (no VAT)" }}
              onValueChange={(v) => v && set("isVatBill", v === "vat")}
            >
              <SelectTrigger id="bill-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="vat">VAT bill (pancha/nana — with 13% VAT)</SelectItem>
                <SelectItem value="plain">Plain bill (kachcha — no VAT)</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          {form.isVatBill && (
            <>
              <FormField label={t("Taxable amount (Rs.)", "करयोग्य रकम (रु.)")} htmlFor="bill-taxable" error={errorField === "bill-taxable" ? formError : null}>
                <Input
                  id="bill-taxable"
                  value={form.taxable}
                  onChange={(e) => set("taxable", e.target.value.replace(/[^\d.]/g, ""))}
                  inputMode="decimal"
                  placeholder="1000.00"
                  className="text-right tabular-nums"
                />
              </FormField>
              <FormField
                label={t("VAT (Rs.)", "भ्याट (रु.)")}
                htmlFor="bill-vat"
                error={errorField === "bill-vat" ? formError : vatCheck && !vatCheck.ok ? vatCheck.message : null}
                hint={vatCheck?.ok ? vatCheck.message : undefined}
              >
                <Input
                  id="bill-vat"
                  value={form.vat}
                  onChange={(e) => set("vat", e.target.value.replace(/[^\d.]/g, ""))}
                  inputMode="decimal"
                  placeholder="130.00"
                  className="text-right tabular-nums"
                />
              </FormField>
            </>
          )}

          <FormField
            label={t("Bill total (Rs.)", "बिल जम्मा (रु.)")}
            htmlFor="bill-total"
            error={errorField === "bill-total" ? formError : totalCheck && !totalCheck.ok ? totalCheck.message : null}
            hint={totalCheck?.ok ? totalCheck.message : undefined}
          >
            <Input
              id="bill-total"
              value={form.total}
              onChange={(e) => set("total", e.target.value.replace(/[^\d.]/g, ""))}
              inputMode="decimal"
              placeholder="1130.00"
              className="text-right tabular-nums"
            />
          </FormField>

          <FormField label={t("Note (optional)", "कैफियत (ऐच्छिक)")} htmlFor="bill-note" className="sm:col-span-2">
            <Textarea id="bill-note" value={form.note} onChange={(e) => set("note", e.target.value)} rows={2} placeholder="e.g. monthly stock from Sita Ram Bhai" />
          </FormField>
        </div>

        {vatCheck?.ok && totalCheck?.ok && (
          <p className="flex items-center gap-1.5 rounded-xl border border-status-success-border bg-status-success-bg px-3 py-2 text-xs font-bold text-status-success-text">
            <CircleCheck size={14} /> The amounts agree with 13% VAT arithmetic.
          </p>
        )}

        {/* ── Photo ─────────────────────────────────────────────────────── */}
        {mode === "create" ? (
          capturedPhoto && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" checked={attachPhoto} onChange={(e) => setAttachPhoto(e.target.checked)} className="size-4 accent-brand" />
              Keep the scanned photo with this record (compressed, ~100 KB)
            </label>
          )
        ) : (
          <div className="rounded-xl border border-border p-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground uppercase">
              <ImageIcon size={13} /> Photo
            </p>
            {bill?.hasPhoto && !replacePhoto ? (
              <div className="mt-2 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/bill-photo/${bill.id}`} alt="Bill photo" loading="lazy" className="h-16 w-24 rounded-lg border border-border object-cover" />
                <Button variant={confirmPhoto ? "destructive" : "ghost"} size="sm" onClick={() => void handleRemovePhoto()}>
                  <Trash2 data-icon="inline-start" /> {confirmPhoto ? "Really remove?" : "Remove photo"}
                </Button>
              </div>
            ) : replacePhoto ? (
              <p className="mt-2 text-sm">{replacePhoto.name} — saved with the bill.</p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">No photo.</p>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setReplacePhoto(file);
                setWantsNewPhoto(!!file);
                e.target.value = "";
              }}
            />
            <Button variant="outline" size="sm" className="mt-2" onClick={() => fileInputRef.current?.click()}>
              {bill?.hasPhoto ? "Replace photo" : "Attach a photo"}
            </Button>
            {wantsNewPhoto && (
              <p className="mt-1.5 text-xs text-muted-foreground">Compressed to ~100 KB before saving — records stay tiny.</p>
            )}
          </div>
        )}

        {rawPayload && (
          <details className="rounded-xl border border-border">
            <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-muted-foreground select-none">Raw QR data (kept with the record)</summary>
            <pre className="overflow-x-auto border-t-2 border-border px-3 py-2 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">{rawPayload}</pre>
          </details>
        )}

        {formError && !errorField && (
          <p ref={formErrorRef} role="alert" tabIndex={-1} className="rounded-xl border border-status-danger-border bg-status-danger-bg px-3 py-2 text-sm font-semibold text-status-danger-text outline-none focus-visible:ring-2 focus-visible:ring-ring">{formError}</p>
        )}

        </fieldset>
        <aside className="product-entry-summary" aria-label={t("Purchase bill preview", "खरिद बिलको पूर्वावलोकन")}>
          <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4 text-sm">
            <div className="border-b border-border pb-3"><p className="text-xs font-semibold text-brand-ink">{t("BILL PREVIEW", "बिलको पूर्वावलोकन")}</p><h3 className="mt-2 break-words text-lg font-bold">{form.vendorName.trim() || t("Vendor name", "बिक्रेताको नाम")}</h3></div>
            <div><p className="text-xs text-ink-muted">{t("Bill type", "बिलको प्रकार")}</p><p className="mt-1 font-semibold">{form.isVatBill ? t("VAT bill", "भ्याट बिल") : t("Plain bill", "साधारण बिल")}</p></div>
            {form.vendorBillNo.trim() && <div><p className="text-xs text-ink-muted">{t("Vendor bill no.", "बिक्रेताको बिल नं.")}</p><p className="mt-1 break-words font-semibold">{form.vendorBillNo}</p></div>}
            {form.isVatBill && <dl className="space-y-2"><div className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">{t("Taxable amount", "करयोग्य रकम")}</dt><dd className="font-semibold">{previewAmount(form.taxable)}</dd></div><div className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">VAT</dt><dd className="font-semibold">{previewAmount(form.vat)}</dd></div></dl>}
            <div className="rounded-xl bg-surface p-3"><p className="text-xs text-ink-muted">{t("Bill total", "बिल जम्मा")}</p><p className="mt-1 text-xl font-bold tabular-nums text-brand-ink">{previewAmount(form.total)}</p></div>
            <p className="text-xs text-ink-muted">{t("Review the amounts against the printed bill before saving.", "सुरक्षित गर्नुअघि छापिएको बिलसँग रकम मिलाउनुहोस्।")}</p>
          </div>
        </aside>
        </div>
        <DialogFooter className="bulk-entry-footer gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            {t("Cancel", "रद्द")}
          </Button>
          {mode === "create" && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleSave(false, true)}
              disabled={saving}
              className="cursor-pointer"
            >
              <Plus data-icon="inline-start" />
              {t("Save & Record Another", "बचत गरि अर्को थप्नुहोस्")}
            </Button>
          )}
          <Button onClick={() => void handleSave(false, false)} disabled={saving} className="cursor-pointer">
            {saving ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Save data-icon="inline-start" />}
            {saving ? t("Saving…", "बचत हुँदैछ…") : mode === "edit" ? t("Save changes", "परिवर्तन बचत") : t("Save bill", "बिल बचत")}
          </Button>
        </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function emptyForm(): FormState {
  return { vendorName: "", vendorPan: "", vendorBillNo: "", isVatBill: true, billDateBs: "", billDateAd: "", taxable: "", vat: "", total: "", note: "" };
}
