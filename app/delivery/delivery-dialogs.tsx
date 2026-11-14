"use client";

import type { BooksAction } from "@/components/use-books-action";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useState } from "react";
import { formatNPR } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import {
  setDeliveryProof,
  settleDelivery,
  returnDelivery,
} from "@/actions/shop-actions";
import type { DeliveryLogData } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/form-field";
import {
  CheckCircle2,
  Banknote,
  BookOpen,
  Smartphone,
  RotateCcw,
  Trash2,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

/* ── Proof of Delivery Dialog ────────────────────────────────────── */

export function ProofDialog({
  log,
  onClose,
  onComplete,
}: {
  log: DeliveryLogData;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { t } = useLanguage();
  const initial = { proof: "", notes: "" };
  const draft = useEntryDraft(`delivery-proof:${log.id}`, initial);
  const { proof, notes } = draft.value;
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (submitting) return;
    if (!proof.trim()) {
      toast.error(
        t(
          "Enter proof of delivery (signature, OTP, or notes).",
          "डेलिभरीको प्रमाण लेख्नुहोस् (OTP, सही वा कैफियत)."
        )
      );
      return;
    }
    setSubmitting(true);
    try {
      const response = await setDeliveryProof(log.id, proof.trim(), notes);
      if (response.ok) {
        toast.success(
          t(
            `Delivery to ${log.destinationClient} confirmed.`,
            `${log.destinationClient} को डेलिभरी पुष्टि भयो.`
          )
        );
        draft.clear(initial);
        onComplete();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !submitting && onClose()}>
      <DialogContent glance>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 size={18} className="text-brand-ink" />{" "}
            {t("Confirm Delivery", "डेलिभरी पुष्टि")}
          </DialogTitle>
          <DialogDescription>
            {t(
              `Record proof of delivery for ${log.destinationClient}. This marks the delivery as DELIVERED.`,
              `${log.destinationClient} को लागि डेलिभरी प्रमाण दर्ता गर्नुहोस्। यसले स्थिति डेलिभर भएको बनाउँछ।`
            )}
          </DialogDescription>
        </DialogHeader>
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
        <div className="space-y-3">
          <FormField
            label={t("Proof of delivery *", "डेलिभरीको प्रमाण *")}
            hint={t(
              "OTP, signature description, or recipient name",
              "OTP, सहीको विवरण वा लिनेको नाम"
            )}
          >
            <Input
              value={proof}
              onChange={(e) => draft.set("proof", e.target.value)}
              placeholder={t(
                "e.g., OTP 1234, Received by Ram",
                "जस्तै, OTP 1234, रामले लिनुभयो"
              )}
              autoFocus
            />
          </FormField>
          <FormField
            label={t("Delivery notes", "डेलिभरी कैफियत")}
            hint={t(
              "Optional — damages, short items, etc.",
              "ऐच्छिक — बिग्रेका/कम सामान आदि."
            )}
          >
            <Textarea
              value={notes}
              onChange={(e) => draft.set("notes", e.target.value)}
              placeholder={t(
                "e.g., 2 items damaged, partial delivery",
                "जस्तै, २ सामान बिग्रेको, आंशिक डेलिभरी"
              )}
              className="min-h-[60px] resize-y"
            />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            {t("Cancel", "रद्द")}
          </Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : <CheckCircle2 size={16} />}
            {t("Confirm Delivered", "डेलिभर भयो")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Settle Dialog ──────────────────────────────────────────────── */

export function SettleDialog({
  log,
  onClose,
  onComplete,
  run,
}: {
  log: DeliveryLogData;
  onClose: () => void;
  onComplete: () => void;
  run: BooksAction;
}) {
  const { t } = useLanguage();
  const initial = { paymentType: "CASH" as "CASH" | "KHATA" | "ONLINE", notes: "", cost: "" };
  const draft = useEntryDraft(`delivery-settle:${log.id}`, initial);
  const { paymentType, notes, cost } = draft.value;
  const textOnly = log.items.length === 0;
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (submitting || (paymentType === "KHATA" && !log.customerName) || (textOnly && !(Number(cost) > 0))) return;
    setSubmitting(true);
    try {
      const response = await run(
        () => settleDelivery(log.id, notes, paymentType, textOnly ? Number(cost) : undefined),
        { what: t("Settling the delivery", "ढुवानी भुक्तानी मिलाउने"), onDone: () => {
          toast.success(t(
            `Delivery to ${log.destinationClient} settled (${paymentType}).`,
            `${log.destinationClient} को भुक्तानी मिल्यो (${paymentType}).`,
          ));
          draft.clear(initial);
          onComplete();
        } },
      );
      if (!response.ok) {
        if (response.code === "LOCKED") onClose();
        else toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !submitting && onClose()}>
      <DialogContent glance>
        <DialogHeader>
          <DialogTitle>
            {t("Settle Payment", "भुक्तानी मिलाउनुहोस्")} — {log.destinationClient}
          </DialogTitle>
          <DialogDescription>
            Total: {formatNPR(log.totalValue)}
            {log.customerName &&
              ` · ${log.customerName}'s khata: ${formatNPR(log.customerBalance)}`}
          </DialogDescription>
        </DialogHeader>
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
        {textOnly && (
          <FormField
            label={t("Total stock cost (Rs.)", "जम्मा स्टक लागत (रु.)")}
            htmlFor="delivery-stock-cost"
            hint={t("The owner must enter the actual cost of the goods in this text-only delivery.", "विवरणमा मात्र रहेको यो डेलिभरीका सामानको वास्तविक लागत मालिकले लेख्नुपर्छ।")}
          >
            <Input id="delivery-stock-cost" type="number" inputMode="decimal" min="0.01" step="0.01" value={cost} onChange={(event) => draft.set("cost", event.target.value)} />
          </FormField>
        )}
        <div className="space-y-3">
          <FormField label={t("Payment Method", "भुक्तानी विधि")}>
            <div className="flex gap-2">
              {(["CASH", "KHATA", "ONLINE"] as const).map((method) => (
                <Button
                  key={method}
                  type="button"
                  variant={paymentType === method ? "default" : "outline"}
                  onClick={() => draft.set("paymentType", method)}
                  className="flex-1"
                >
                  {method === "CASH" ? (
                    <Banknote size={15} />
                  ) : method === "KHATA" ? (
                    <BookOpen size={15} />
                  ) : (
                    <Smartphone size={15} />
                  )}
                  {method === "CASH"
                    ? t("Cash", "नगद")
                    : method === "KHATA"
                    ? t("Khata", "खाता")
                    : t("Online", "अनलाइन")}
                </Button>
              ))}
            </div>
          </FormField>
          {paymentType === "KHATA" ? (
            log.customerName ? (
              <p className="rounded-xl bg-info/10 p-3 text-xs text-info">
                {t("Will add", "थपिनेछ")}{" "}
                <span className="font-bold">{formatNPR(log.totalValue)}</span>{" "}
                {t("to", "मा")} {log.customerName}
                {t("'s khata balance.", "को खातामा.")}
              </p>
            ) : (
              <p className="rounded-xl bg-danger/10 p-3 text-xs text-danger">
                {t(
                  "This delivery isn't linked to a customer, so there's no khata to add to. Pick Cash or Online.",
                  "यो डेलिभरी ग्राहकसँग जोडिएको छैन — खातामा थप्न मिल्दैन। नगद वा अनलाइन रोज्नुहोस्."
                )}
              </p>
            )
          ) : (
            <p className="rounded-xl bg-success/10 p-3 text-xs text-success">
              {t(
                "Paid in full on delivery — raised as a numbered sales bill.",
                "डेलिभरीमै पूरा भुक्तानी — बिल बन्नेछ."
              )}
            </p>
          )}
          <FormField label={t("Notes", "कैफियत")} hint={t("Optional", "ऐच्छिक")}>
            <Input
              value={notes}
              onChange={(e) => draft.set("notes", e.target.value)}
              placeholder={t("e.g., Paid in full, half paid...", "जस्तै, पूरा तिरियो, आधा तिरियो...")}
            />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            {t("Cancel", "रद्द")}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || (paymentType === "KHATA" && !log.customerName) || (textOnly && !(Number(cost) > 0))}
          >
            {submitting ? <Loader2 className="animate-spin" /> : <CheckCircle2 size={16} />}
            {t("Settle", "मिलाउनुहोस्")} {formatNPR(log.totalValue)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Return Dialog ──────────────────────────────────────────────── */

export function ReturnDialog({
  log,
  onClose,
  onComplete,
}: {
  log: DeliveryLogData;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { t } = useLanguage();
  const initial = { notes: "" };
  const draft = useEntryDraft(`delivery-return:${log.id}`, initial);
  const { notes } = draft.value;
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!notes.trim()) {
      toast.error(t("Enter a reason for the return.", "फिर्ताको कारण लेख्नुहोस्."));
      return;
    }
    setSubmitting(true);
    try {
      const response = await returnDelivery(log.id, notes.trim());
      if (response.ok) {
        toast.success(
          t(
            `Delivery to ${log.destinationClient} returned — stock restored.`,
            `${log.destinationClient} को डेलिभरी फिर्ता — स्टक फर्कियो.`
          )
        );
        draft.clear(initial);
        onComplete();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !submitting && onClose()}>
      <DialogContent glance>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-danger">
            <RotateCcw size={18} /> {t("Return Delivery?", "डेलिभरी फिर्ता?")}
          </DialogTitle>
          <DialogDescription>
            {t(
              `All ${log.items.length} items will be restored to inventory. This action cannot be undone.`,
              `सबै ${log.items.length} सामान स्टकमा फर्किन्छ। यो काम फिर्ता गर्न मिल्दैन।`
            )}
          </DialogDescription>
        </DialogHeader>
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
        <FormField
          label={t("Return reason *", "फिर्ताको कारण *")}
          hint={t("Why is this being returned?", "किन फिर्ता गरिँदैछ?")}
        >
          <Textarea
            value={notes}
            onChange={(e) => draft.set("notes", e.target.value)}
            placeholder="e.g., Customer refused delivery, wrong items sent"
            className="min-h-[80px] resize-y"
          />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            {t("Cancel", "रद्द")}
          </Button>
          <Button variant="destructive" onClick={handleSubmit} disabled={submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : <RotateCcw size={16} />}
            {t("Return & Restore Stock", "फिर्ता र स्टक पुनर्स्थापना")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Delete Confirm Dialog ─────────────────────────────────────── */

export function DeleteDeliveryDialog({
  target,
  onClose,
  onConfirm,
  busy,
}: {
  target: DeliveryLogData | null;
  onClose: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const { t } = useLanguage();
  if (!target) return null;

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-danger">
            <Trash2 size={18} />
            {t("Delete delivery to", "डेलिभरी मेटाउनुहोस्")} {target.destinationClient}?
          </DialogTitle>
          <DialogDescription>
            {t(
              "Stock will be returned to inventory. If the goods were already delivered, use Return or Settle instead.",
              "सामान स्टकमा फर्किन्छ। पहिले नै डेलिभर भएको भए फिर्ता वा सेटल प्रयोग गर्नुहोस्."
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t("Cancel", "रद्द")}
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Trash2 size={16} />}
            {t("Delete", "मेटाउनुहोस्")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
