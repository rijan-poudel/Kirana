"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Loader2, Plus, Search, Star, UserPlus, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import type { CustomerOption } from "@/lib/types";
import { formatNPR } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createCustomer } from "@/actions/shop-actions";

/**
 * Searchable customer picker ("command palette" style). Typing filters by name,
 * phone or area, favourites float to the top, arrows + Enter select, Escape closes.
 * Used on the counter to pin a regular customer and inside checkout for khata bills.
 */
export default function CustomerPicker({
  customers,
  selectedId,
  onSelect,
  onCustomerCreated,
  allowClear = false,
  autoOpen = false,
  label = "Pick a customer",
  popoverWidth,
}: {
  customers: CustomerOption[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onCustomerCreated?: (customer: CustomerOption) => void;
  allowClear?: boolean;
  autoOpen?: boolean;
  label?: string;
  popoverWidth?: string;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(autoOpen);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [localCustomers, setLocalCustomers] = useState<CustomerOption[]>(customers);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Quick Customer Creation modal
  const [newCustModalOpen, setNewCustModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newCreditLimit, setNewCreditLimit] = useState("");
  const [savingCust, setSavingCust] = useState(false);

  useEffect(() => {
    setLocalCustomers(customers);
  }, [customers]);

  const selected = localCustomers.find((c) => c.id === selectedId) ?? null;

  const options = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = term
      ? localCustomers.filter(
          (c) =>
            c.name.toLowerCase().includes(term) ||
            (c.phone ?? "").toLowerCase().includes(term) ||
            c.address.toLowerCase().includes(term),
        )
      : localCustomers;
    return [...filtered]
      .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite))
      .slice(0, 60);
  }, [localCustomers, query]);

  const hasExactMatch = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return false;
    return localCustomers.some((c) => c.name.trim().toLowerCase() === term);
  }, [localCustomers, query]);

  function handleOpenNewCustomer(initialName?: string) {
    setNewName(initialName ?? query.trim());
    setNewPhone("");
    setNewAddress("");
    setNewCreditLimit("");
    setNewCustModalOpen(true);
  }

  async function handleSaveCustomer(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const name = newName.trim();
    if (!name) {
      toast.error(t("Customer name is required", "ग्राहकको नाम अनिवार्य छ"));
      return;
    }

    if (!newPhone.trim()) {
      toast.error(t("Customer phone number is required", "ग्राहकको फोन नम्बर अनिवार्य छ"));
      return;
    }
    setSavingCust(true);
    try {
      const res = await createCustomer({
        name,
        phone: newPhone.trim(),
        address: newAddress.trim() || "Local",
        creditLimit: newCreditLimit ? Number(newCreditLimit) : undefined,
      });

      if (!res.ok) {
        toast.error(res.error || t("Failed to create customer", "ग्राहक थप्न सकिएन"));
        return;
      }

      const created: CustomerOption = {
        id: res.data.id,
        name,
        phone: newPhone.trim(),
        address: newAddress.trim() || "Local",
        currentBalance: 0,
        creditLimit: newCreditLimit ? Number(newCreditLimit) : null,
        isFavorite: false,
      };

      setLocalCustomers((prev) => [created, ...prev]);
      onCustomerCreated?.(created);
      onSelect(created.id);
      toast.success(t(`Customer "${name}" added to Khata`, `ग्राहक "${name}" खातामा थपियो`));
      setNewCustModalOpen(false);
      setOpen(false);
    } catch {
      toast.error(t("Failed to save customer", "ग्राहक सुरक्षित गर्न सकिएन"));
    } finally {
      setSavingCust(false);
    }
  }

  // Close on outside tap or Escape.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setHighlight(0);
      setTimeout(() => searchRef.current?.focus(), 20);
    }
  }, [open]);

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((h) => Math.min(h + 1, options.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (event.key === "Escape") {
      setOpen(false);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = options[highlight];
      if (target) {
        onSelect(target.id);
        setOpen(false);
      }
    }
  }

  return (
    <div ref={rootRef} className="relative" data-customer-picker style={popoverWidth ? { width: popoverWidth } : undefined}>
      {allowClear && selected && (
        <button
          type="button"
          aria-label={`Clear customer ${selected.name}`}
          className="absolute top-1/2 right-8 z-10 flex h-5 w-5 -translate-y-1/2 shrink-0 items-center justify-center rounded-full text-muted-foreground/70 hover:bg-background hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(null);
          }}
        >
          <X size={13} />
        </button>
      )}
      <button
        type="button"
        data-picker-trigger
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={selected ? `Customer: ${selected.name}` : label}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex min-h-[42px] w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
          selected
            ? "border-primary/40 bg-primary/5 text-foreground hover:bg-primary/10"
            : "border-border bg-background text-muted-foreground hover:bg-muted",
        )}
      >
        <UserRound size={16} className="shrink-0" />
        {selected ? (
          <span className="min-w-0 flex-1 text-left">
            <span className="flex items-center gap-1 truncate font-semibold text-foreground">
              {selected.isFavorite && <Star size={13} className="fill-amber-400 text-amber-400" />}
              {selected.name}
            </span>
            <span className="block truncate text-xs text-muted-foreground mt-0.5">
              {selected.phone || selected.address || "Walk-in"}
              {selected.currentBalance > 0 ? (
                <> • owes <Amount value={selected.currentBalance} size="xs" color="warning" weight="bold" /></>
              ) : selected.currentBalance < 0 ? (
                <> • advance <Amount value={-selected.currentBalance} size="xs" color="success" weight="bold" /></>
              ) : ""}
            </span>
          </span>
        ) : (
          <span className="min-w-0 flex-1 text-left">{label}</span>
        )}
        <ChevronDown size={16} className={cn("shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 sm:right-auto z-50 mt-1.5 min-w-[280px] max-w-[calc(100vw-2rem)] sm:max-w-md overflow-hidden rounded-xl border border-border bg-surface dark:bg-surface-elevated text-ink shadow-xl">
          <div className="relative border-b border-border p-2">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlight(0);
              }}
              onKeyDown={handleKey}
              placeholder={t("Search name, phone or area…", "नाम, फोन वा क्षेत्र खोज्नुहोस्…")}
          aria-label={t("Search name, phone or area", "नाम, फोन वा क्षेत्र खोज्नुहोस्")}
              className="h-9 pl-8 pr-8 [&::-webkit-search-cancel-button]:hidden"
              role="combobox"
              aria-expanded
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 rounded-full hover:bg-muted"
                title={t("Clear customer search", "खोजी खाली गर्नुहोस्")}
                aria-label={t("Clear customer search", "खोजी खाली गर्नुहोस्")}
              >
                <X size={14} />
              </button>
            )}
          </div>
          <ul role="listbox" className="max-h-64 w-full overflow-y-auto p-1.5">
            {options.length === 0 && (
              <li className="px-3 py-3 text-sm text-muted-foreground">No customer matches “{query}”.</li>
            )}
            {options.map((c, index) => (
              <li key={c.id} role="option" aria-selected={index === highlight}>
                <button
                  type="button"
                  data-picker-option
                  onClick={() => {
                    onSelect(c.id);
                    setOpen(false);
                  }}
                  onMouseEnter={() => setHighlight(index)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm",
                    index === highlight && "bg-accent text-accent-foreground",
                  )}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">
                    {c.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 truncate font-medium">
                      {c.isFavorite && <Star size={12} className="shrink-0 fill-amber-400 text-amber-400" />}
                      {c.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {c.address}
                      {c.phone ? ` · ${c.phone}` : ""}
                    </span>
                  </span>
                  {c.currentBalance > 0 ? (
                    <Amount value={c.currentBalance} size="xs" color="warning" weight="bold" />
                  ) : c.currentBalance < -0.01 ? (
                    <Amount value={-c.currentBalance} size="xs" color="success" weight="bold" prefix="−Rs. " />
                  ) : null}
                </button>
              </li>
            ))}
          </ul>

          {/* Quick Add Customer CTA footer in dropdown */}
          <div className="flex items-center justify-between border-t border-border bg-surface-muted/40 p-2">
            {query.trim() && !hasExactMatch ? (
              <button
                type="button"
                onClick={() => handleOpenNewCustomer(query.trim())}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-bold text-brand bg-brand/10 hover:bg-brand/20 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <UserPlus size={13} className="shrink-0" />
                  <span className="truncate">{t(`+ Add "${query.trim()}" as Customer`, `+ "${query.trim()}" लाई नयाँ ग्राहक बनाउनुहोस्`)}</span>
                </span>
                <span className="shrink-0 text-[10px] text-brand/80 font-mono">Quick ↵</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenNewCustomer()}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1 text-xs font-semibold text-brand hover:bg-brand/10 transition-colors cursor-pointer"
              >
                <UserPlus size={13} />
                <span>{t("+ New Customer", "+ नयाँ ग्राहक थप्नुहोस्")}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quick Customer Creation Dialog */}
      <Dialog open={newCustModalOpen} onOpenChange={setNewCustModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <UserPlus className="h-5 w-5 text-brand" />
              <span>{t("Quick Add Customer to Khata", "नयाँ ग्राहक खातामा थप्नुहोस्")}</span>
            </DialogTitle>
            <DialogDescription>
              {t("Register customer to instantly pin or bill on credit (उधारो).", "काउन्टरमै ग्राहक दर्ता गरी तुरुन्त खाता बिल बनाउनुहोस्।")}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCustomer} className="space-y-3.5 py-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-ink uppercase tracking-wide">
                {t("Customer Name", "ग्राहकको नाम")} *
              </label>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t("e.g. Shyam Sundar, Maya Devi…", "जस्तै: श्याम सुन्दर, माया देवी…")}
                required
                autoFocus
                className="h-10 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink uppercase tracking-wide">
                  {t("Mobile Phone", "मोबाइल नम्बर")}
                </label>
                <Input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="98XXXXXXXX"
                  type="tel"
                  required
                  className="h-10 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-ink uppercase tracking-wide">
                  {t("Credit Limit (रु.)", "उधारो सीमा (रु.)")}
                </label>
                <Input
                  value={newCreditLimit}
                  onChange={(e) => setNewCreditLimit(e.target.value)}
                  placeholder="0 (Unlimited)"
                  type="number"
                  min={0}
                  className="h-10 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-ink uppercase tracking-wide">
                {t("Address / Area / Tole", "ठेगाना / टोल / वडा")}
              </label>
              <Input
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                placeholder={t("e.g. Ward 4, Chowk", "जस्तै: वडा ४, मिलन चोक")}
                className="h-10 text-sm"
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNewCustModalOpen(false)}
                disabled={savingCust}
              >
                {t("Cancel", "रद्द")}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={savingCust || !newName.trim() || !newPhone.trim()}
              >
                {savingCust ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                    <span>{t("Saving…", "सुरक्षित गर्दै…")}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4 mr-1.5" />
                    <span>{t("Add & Select Customer", "दर्ता गरी रोज्नुहोस्")}</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}