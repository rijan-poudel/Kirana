"use client";

import { useEffect, useState } from "react";
import {
  Clock,
  Banknote,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  UserCheck,
  RotateCcw,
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
  getCurrentShift,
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
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Open Shift Form
  const [cashierName, setCashierName] = useState("");
  const [openingFloat, setOpeningFloat] = useState("1000");

  // Close Shift Form
  const [countedCash, setCountedCash] = useState("");
  const [closingNotes, setClosingNotes] = useState("");

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      getCurrentShift()
        .then((res) => {
          if (res.ok) setCurrentShift(res.data);
        })
        .finally(() => setLoading(false));
    }
  }, [isOpen]);

  async function handleOpenShift() {
    if (!cashierName.trim()) {
      toast.error(lang === "ne" ? "क्यासियरको नाम लेख्नुहोस्।" : "Enter cashier's name.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await openShift({
        cashierName: cashierName.trim(),
        openingFloat: parseFloat(openingFloat) || 0,
      });
      if (res.ok) {
        toast.success(
          lang === "ne"
            ? `${cashierName} को सिफ्ट सुरु भयो!`
            : `Shift started for ${cashierName}!`
        );
        setCurrentShift(res.data);
        onShiftChanged?.();
        onClose();
      } else {
        toast.error(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloseShift() {
    if (!currentShift) return;
    const counted = parseFloat(countedCash);
    if (isNaN(counted) || counted < 0) {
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
        toast.success(
          lang === "ne"
            ? `सिफ्ट बन्द भयो। फरक: ${formatNPR(res.data.variance)}`
            : `Shift closed. Cash variance: ${formatNPR(res.data.variance)}`
        );
        setCurrentShift(null);
        onShiftChanged?.();
        onClose();
      } else {
        toast.error(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-ink">
            <Clock className="h-5 w-5 text-brand" />
            <span>
              {currentShift
                ? lang === "ne"
                  ? "सिफ्ट बन्द तथा नगद हिसाब (End Shift)"
                  : "Close Cashier Shift"
                : lang === "ne"
                ? "नयाँ सिफ्ट सुरु गर्नुहोस् (Start Shift)"
                : "Open Cashier Shift"}
            </span>
          </DialogTitle>
          <DialogDescription>
            {currentShift
              ? lang === "ne"
                ? `चालु सिफ्ट: ${currentShift.cashierName} (सुरु: ${new Date(currentShift.openedAt).toLocaleTimeString()})`
                : `Active Shift: ${currentShift.cashierName} · Count cash in drawer to close.`
              : lang === "ne"
              ? "काउन्टर बस्ने कर्मचारीको नाम र ओपनिङ क्यास दर्ता गर्नुहोस्।"
              : "Record the cashier on duty and opening drawer float."}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex h-32 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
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
              <label className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "दराजमा गनिएको कुल नगद (रु.) *" : "Counted Cash in Drawer (Rs.) *"}
              </label>
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                placeholder="e.g. 15450"
                className="font-mono text-sm font-bold"
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "कैफियत / टिप्पणी" : "Shift Closing Notes"}
              </label>
              <Input
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder={lang === "ne" ? "जस्तै, खुद्रा पैसा अपुग, थप नगद राखियो" : "e.g. Short on Rs. 10 notes"}
                className="text-xs"
              />
            </div>
          </div>
        ) : (
          /* ── OPEN SHIFT MODAL ── */
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "क्यासियरको नाम *" : "Cashier Name *"}
              </label>
              <Input
                value={cashierName}
                onChange={(e) => setCashierName(e.target.value)}
                placeholder="e.g. Ramesh / Milan"
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "सुरुवाती खुद्रा नगद (Opening Float Rs.)" : "Opening Drawer Float (Rs.)"}
              </label>
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="100"
                value={openingFloat}
                onChange={(e) => setOpeningFloat(e.target.value)}
                placeholder="1000"
                className="font-mono text-sm font-bold"
              />
              <p className="text-[11px] text-ink-muted">
                {lang === "ne"
                  ? "काउन्टर सुरु गर्दा दराजमा भएको खुद्रा पैसा।"
                  : "Cash already in drawer at start of shift for change."}
              </p>
            </div>
          </div>
        )}

        <DialogFooter showCloseButton>
          {currentShift ? (
            <Button
              onClick={handleCloseShift}
              disabled={submitting || !countedCash}
              className="pill-primary bg-danger text-white hover:bg-danger/90"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
              <span>{lang === "ne" ? "सिफ्ट बन्द गर्नुहोस्" : "Close Shift"}</span>
            </Button>
          ) : (
            <Button
              onClick={handleOpenShift}
              disabled={submitting || !cashierName.trim()}
              className="pill-primary"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              <span>{lang === "ne" ? "सिफ्ट सुरु गर्नुहोस्" : "Start Shift"}</span>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
