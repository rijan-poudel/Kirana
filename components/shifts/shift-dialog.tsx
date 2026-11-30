"use client";

import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useEffect, useId, useState } from "react";
import {
  Clock,
  Loader2,
  LogOut,
  LogIn,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNPR } from "@/lib/format";
import { useLanguage } from "@/components/language";
import {
  getShiftContext,
  openShift,
  closeShift,
  type CashierShiftData,
} from "@/actions/shift-actions";

export function ShiftDialog({
  isOpen,
  onClose,
  onShiftChanged,
}: {
  isOpen: boolean;
  onClose: () => void;
  onShiftChanged?: () => void;
}) {
  const { lang, t } = useLanguage();
  const [currentShift, setCurrentShift] = useState<CashierShiftData | null>(null);
  const [operator, setOperator] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const cashierId = useId();
  const openingId = useId();
  const countedId = useId();
  const notesId = useId();

  const openingInitial = { cashierName: "", openingFloat: "" };
  const closingInitial = { countedCash: "", closingNotes: "" };
  const openingDraft = useEntryDraft("shift-open", openingInitial);
  const closingDraft = useEntryDraft(`shift-close:${currentShift?.id ?? "loading"}`, closingInitial);
  const { openingFloat } = openingDraft.value;
  const cashierName = operator ?? openingDraft.value.cashierName;
  const { countedCash, closingNotes } = closingDraft.value;
  const activeDraft = currentShift ? closingDraft : openingDraft;

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    setLoading(true);
    setLoadError("");
    getShiftContext()
      .then(({ operator, shift: res }) => {
        if (!active) return;
        setOperator(operator);
        if (res.ok) setCurrentShift(res.data);
        else setLoadError(res.error);
      })
      .catch(() => {
        if (active) setLoadError(t("Couldn’t load the shift.", "सिफ्ट खोल्न सकिएन।"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [isOpen, lang, reload, t]);

  async function handleOpenShift() {
    if (submitting) return;
    if (!cashierName.trim()) {
      toast.error(lang === "ne" ? "क्यासियरको नाम लेख्नुहोस्।" : "Enter cashier's name.");
      return;
    }
    const float = Number(openingFloat);
    if (!openingFloat.trim() || !Number.isFinite(float) || float < 0) {
      toast.error(t("Enter the cash already in the drawer, or 0 if it’s empty.", "दराजमा भएको नगद वा खाली भए ० लेख्नुहोस्।"));
      return;
    }
    setSubmitting(true);
    try {
      const res = await openShift({
        cashierName: cashierName.trim(),
        openingFloat: float,
      });
      if (res.ok) {
        toast.success(
          lang === "ne"
            ? `${cashierName} को सिफ्ट सुरु भयो!`
            : `Shift started for ${cashierName}!`
        );
        openingDraft.clear(openingInitial);
        setCurrentShift(res.data);
        onShiftChanged?.();
        onClose();
      } else {
        toast.error(res.error);
      }
    } catch {
      toast.error(t("Couldn’t save the shift. Check its status before trying again.", "सिफ्ट सुरक्षित गर्न सकिएन। फेरि प्रयास गर्नुअघि अवस्था जाँच्नुहोस्।"));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloseShift() {
    if (!currentShift || submitting) return;
    const counted = countedCash.trim() ? Number(countedCash) : NaN;
    if (!Number.isFinite(counted) || counted < 0) {
      toast.error(lang === "ne" ? "गनेको नगद रकम लेख्नुहोस्।" : "Enter the counted cash amount.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await closeShift({
        shiftId: currentShift.id,
        countedCash: counted,
        notes: closingNotes.trim(),
      });
      if (res.ok) {
        const variance = res.data.variance;
        const difference = formatNPR(Math.abs(variance));
        toast.success(variance === 0 ? t("Shift closed. Cash matched.", "सिफ्ट बन्द भयो। नगद मिल्यो।") :
          variance < 0 ? t(`Shift closed. Cash was short by ${difference}.`, `सिफ्ट बन्द भयो। ${difference} नगद कम भयो।`) :
          t(`Shift closed. Cash was over by ${difference}.`, `सिफ्ट बन्द भयो। ${difference} नगद बढी भयो।`));
        closingDraft.clear(closingInitial);
        setCurrentShift(null);
        onShiftChanged?.();
        onClose();
      } else {
        toast.error(res.error);
      }
    } catch {
      toast.error(t("Couldn’t save the shift. Check its status before trying again.", "सिफ्ट सुरक्षित गर्न सकिएन। फेरि प्रयास गर्नुअघि अवस्था जाँच्नुहोस्।"));
    } finally {
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
      <DialogContent glance>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-ink">
            <Clock className="h-5 w-5 text-brand-ink" />
            <span>
              {loading || loadError
                ? t("Cashier shift", "क्यासियर सिफ्ट")
                : currentShift
                ? lang === "ne"
                  ? "सिफ्ट बन्द तथा नगद हिसाब (End Shift)"
                  : "Close Cashier Shift"
                : lang === "ne"
                ? "नयाँ सिफ्ट सुरु गर्नुहोस् (Start Shift)"
                : "Open Cashier Shift"}
            </span>
          </DialogTitle>
          <DialogDescription>
            {loading
              ? t("Checking the current shift…", "चालु सिफ्ट जाँच्दै…")
              : loadError
              ? t("The shift status is unavailable.", "सिफ्टको अवस्था उपलब्ध छैन।")
              : currentShift
              ? lang === "ne"
                ? `चालु सिफ्ट: ${currentShift.cashierName} (सुरु: ${new Date(currentShift.openedAt).toLocaleTimeString()})`
                : `Active Shift: ${currentShift.cashierName} · Count cash in drawer to close.`
              : lang === "ne"
              ? "काउन्टर बस्ने कर्मचारीको नाम र ओपनिङ क्यास दर्ता गर्नुहोस्।"
              : "Record the cashier on duty and opening drawer float."}
          </DialogDescription>
        </DialogHeader>
        <form className="min-w-0 space-y-3" onSubmit={(event) => {
          event.preventDefault();
          if (loading || loadError) return;
          if (currentShift) void handleCloseShift();
          else void handleOpenShift();
        }}>
          {!loading && !loadError && activeDraft.saved && <Button type="button" variant="outline" disabled={submitting} onClick={activeDraft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

          {loading ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
            </div>
          ) : loadError ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-danger">{loadError}</p>
              <Button type="button" variant="outline" onClick={() => setReload((value) => value + 1)}>{t("Try again", "फेरि प्रयास गर्नुहोस्")}</Button>
            </div>
          ) : currentShift ? (
            /* ── CLOSE SHIFT MODAL ── */
            <div className="space-y-4 py-2">
              <div className="rounded-2xl border border-border bg-surface-muted/50 p-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-ink-muted">{lang === "ne" ? "क्यासियर:" : "Cashier:"}</span>
                  <span className="font-bold text-ink">{currentShift.cashierName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">{lang === "ne" ? "सुरुवाती नगद (Float):" : "Opening Float:"}</span>
                  <span className="font-bold text-ink">{formatNPR(currentShift.openingFloat)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">{lang === "ne" ? "सुरु मिति:" : "Started:"}</span>
                  <span className="text-ink font-semibold">{new Date(currentShift.openedAt).toLocaleTimeString()}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor={countedId} className="text-xs font-bold text-ink-muted uppercase">
                  {lang === "ne" ? "दराजमा गनिएको कुल नगद (रु.) *" : "Counted Cash in Drawer (Rs.) *"}
                </label>
                <Input
                  id={countedId}
                  type="number"
                  disabled={submitting}
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={countedCash}
                  onChange={(e) => closingDraft.set("countedCash", e.target.value)}
                  placeholder="e.g. 15450"
                  className="font-mono text-sm font-bold"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor={notesId} className="text-xs font-bold text-ink-muted uppercase">
                  {lang === "ne" ? "कैफियत / टिप्पणी" : "Shift Closing Notes"}
                </label>
                <Input
                  id={notesId}
                  disabled={submitting}
                  value={closingNotes}
                  onChange={(e) => closingDraft.set("closingNotes", e.target.value)}
                  placeholder={lang === "ne" ? "जस्तै, खुद्रा पैसा अपुग, थप नगद राखियो" : "e.g. Short on Rs. 10 notes"}
                  className="text-xs"
                />
              </div>
            </div>
          ) : (
            /* ── OPEN SHIFT MODAL ── */
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label htmlFor={cashierId} className="text-xs font-bold text-ink-muted uppercase">
                  {lang === "ne" ? "क्यासियरको नाम *" : "Cashier Name *"}
                </label>
                <Input
                  id={cashierId}
                  disabled={submitting || operator !== null}
                  value={cashierName}
                  onChange={(e) => openingDraft.set("cashierName", e.target.value)}
                  placeholder="e.g. Ramesh / Milan"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor={openingId} className="text-xs font-bold text-ink-muted uppercase">
                  {lang === "ne" ? "सुरुवाती खुद्रा नगद (Opening Float Rs.)" : "Opening Drawer Float (Rs.)"}
                </label>
                <Input
                  id={openingId}
                  type="number"
                  disabled={submitting}
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={openingFloat}
                  onChange={(e) => openingDraft.set("openingFloat", e.target.value)}
                  placeholder="0.00"
                  className="font-mono text-sm font-bold"
                />
                <p className="text-xs text-ink-muted">
                  {lang === "ne"
                    ? "काउन्टर सुरु गर्दा दराजमा भएको खुद्रा पैसा।"
                    : "Cash already in drawer at start of shift for change."}
                </p>
                <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={() => openingDraft.set("openingFloat", "0")}>
                  {t("Drawer is empty", "दराज खाली छ")}
                </Button>
              </div>
            </div>
          )}

          <DialogFooter showCloseButton={!submitting}>
            {loading || loadError ? null : currentShift ? (
              <Button
                variant="destructive-solid"
                type="submit"
                disabled={submitting || !countedCash}
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                <span>{lang === "ne" ? "सिफ्ट बन्द गर्नुहोस्" : "Close Shift"}</span>
              </Button>
            ) : (
              <Button
                type="submit"
                disabled={submitting || !cashierName.trim() || !openingFloat.trim()}
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                <span>{lang === "ne" ? "सिफ्ट सुरु गर्नुहोस्" : "Start Shift"}</span>
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
