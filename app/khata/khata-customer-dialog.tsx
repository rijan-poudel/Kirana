"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FormField, parseInputNumber } from "@/components/form-field";
import type { CustomerOption } from "@/lib/types";
import { useLanguage } from "@/components/language";
import { createCustomer, updateCustomer } from "@/actions/shop-actions";

export function KhataCustomerDialog({
  target,
  onClose,
  onSaved,
}: {
  target: { mode: "new" } | { mode: "edit"; customer: CustomerOption } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { lang, t } = useLanguage();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [creditLimitStr, setCreditLimitStr] = useState("");
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!target) return;
    if (target.mode === "edit") {
      setName(target.customer.name);
      setPhone(target.customer.phone ?? "");
      setAddress(target.customer.address);
      setCreditLimitStr(target.customer.creditLimit ? String(target.customer.creditLimit) : "");
    } else {
      setName("");
      setPhone("");
      setAddress("");
      setCreditLimitStr("");
    }
  }, [target]);

  if (!target) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !target) return;

    if (!name.trim()) {
      toast.error(lang === "ne" ? "ग्राहकको नाम आवश्यक छ।" : "Customer name is required.");
      return;
    }
    if (!address.trim()) {
      toast.error(lang === "ne" ? "ठेगाना आवश्यक छ।" : "Address is required.");
      return;
    }

    const limitVal = parseFloat(creditLimitStr);
    const creditLimit = !isNaN(limitVal) && limitVal > 0 ? limitVal : null;

    setSaving(true);
    try {
      if (target.mode === "new") {
        const res = await createCustomer({
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
          creditLimit,
        });

        if (!res.ok) {
          toast.error(res.error);
          return;
        }

        toast.success(lang === "ne" ? `${name} खातामा थपियो।` : `${name} added to khata.`);
      } else {
        const res = await updateCustomer(target.customer.id, {
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
          creditLimit,
        });

        if (!res.ok) {
          toast.error(res.error);
          return;
        }

        toast.success(lang === "ne" ? "ग्राहकको विवरण अद्यावधिक भयो।" : "Customer updated.");
      }

      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to save customer");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAndAddAnother() {
    if (saving || target?.mode !== "new") return;

    if (!name.trim()) {
      toast.error(lang === "ne" ? "ग्राहकको नाम आवश्यक छ।" : "Customer name is required.");
      nameInputRef.current?.focus();
      return;
    }
    if (!address.trim()) {
      toast.error(lang === "ne" ? "ठेगाना आवश्यक छ।" : "Address is required.");
      return;
    }

    const limitVal = parseFloat(creditLimitStr);
    const creditLimit = !isNaN(limitVal) && limitVal > 0 ? limitVal : null;

    setSaving(true);
    try {
      const res = await createCustomer({
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        creditLimit,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(
        lang === "ne"
          ? `${name} खातामा थपियो! अर्को ग्राहक थप्नुहोस्।`
          : `${name} added to khata! Ready for next customer.`
      );
      onSaved();
      setName("");
      setPhone("");
      setAddress("");
      setCreditLimitStr("");
      setTimeout(() => nameInputRef.current?.focus(), 50);
    } catch (err: any) {
      toast.error(err.message || "Failed to save customer");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {target.mode === "new"
                ? lang === "ne" ? "नयाँ ग्राहक दर्ता" : "Add New Customer"
                : lang === "ne" ? "ग्राहक विवरण सम्पादन" : "Edit Customer"}
            </DialogTitle>
            <DialogDescription>
              {lang === "ne"
                ? "नियमित उधारो खाता तथा सम्पर्क विवरण।"
                : "Record customer details for credit tracking and reminders."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted uppercase">
                {lang === "ne" ? "ग्राहकको नाम *" : "Customer Name *"}
              </label>
              <Input
                ref={nameInputRef}
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ram Bahadur Thapa"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted uppercase">
                {lang === "ne" ? "फोन नम्बर" : "Phone Number"}
              </label>
              <Input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted uppercase">
                {lang === "ne" ? "ठेगाना / टोल *" : "Address / Area *"}
              </label>
              <Input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Gaindakot Ward No. 1, Milan Chowk"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-ink-muted uppercase">
                  {lang === "ne" ? "उधारो सीमा (रु.)" : "Credit Limit (Rs.)"}
                </label>
                <span className="text-xs text-ink-muted">
                  {lang === "ne" ? "ऐच्छिक" : "Optional"}
                </span>
              </div>
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="100"
                value={creditLimitStr}
                onChange={(e) => setCreditLimitStr(e.target.value)}
                placeholder={lang === "ne" ? "जस्तै, ५००० (८०% मा सतर्क, १००% मा रोक्छ)" : "e.g. 5000 (Warns @ 80%, blocks @ 100%)"}
              />
            </div>
          </div>

          <DialogFooter showCloseButton>
            {target.mode === "new" && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleSaveAndAddAnother}
                disabled={saving}
                className="gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{lang === "ne" ? "सुरक्षित गरी अर्को थप्नुहोस्" : "Save & Add Another"}</span>
              </Button>
            )}
            <Button type="submit" disabled={saving} className="cursor-pointer">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>
                {target.mode === "new"
                  ? lang === "ne" ? "ग्राहक सुरक्षित गर्नुहोस्" : "Save Customer"
                  : lang === "ne" ? "विवरण अद्यावधिक गर्नुहोस्" : "Update Customer"}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
