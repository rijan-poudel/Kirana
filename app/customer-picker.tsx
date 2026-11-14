"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type AriaAttributes } from "react";
import { Loader2, Star, UserPlus, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import type { CustomerOption } from "@/lib/types";
import { Amount } from "@/components/ui/amount";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useEntryDraft } from "@/hooks/use-entry-draft";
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
  inputId,
  onEscape,
  label,
  popoverWidth,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  customers: CustomerOption[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onCustomerCreated?: (customer: CustomerOption) => void;
  allowClear?: boolean;
  inputId?: string;
  onEscape?: () => void;
  label?: string;
  popoverWidth?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
}) {
  const { t } = useLanguage();
  const inputLabel = label ?? t("Pick a customer", "ग्राहक छान्नुहोस्");
  const [open, setOpen] = useState(false);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [localCustomers, setLocalCustomers] = useState<CustomerOption[]>(customers);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Keep customer details next to the search field.
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const empty = { newName: "", newPhone: "", newAddress: "", newCreditLimit: "" };
  const draft = useEntryDraft("quick-customer", empty);
  const { newName, newPhone, newAddress, newCreditLimit } = draft.value;
  const phoneRef = useRef<HTMLInputElement>(null);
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
    if (draft.saved && draft.saved.newName.toLowerCase() === initialName?.toLowerCase()) draft.resume();
    else if (newName !== initialName) draft.update({ ...empty, newName: initialName ?? query.trim() });
    setOpen(false);
    setCreatingCustomer(true);
    requestAnimationFrame(() => phoneRef.current?.focus());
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
      draft.clear(empty);
      setQuery("");
      setCreatingCustomer(false);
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
    if (open) document.getElementById(`${listId}-${highlight}`)?.scrollIntoView({ block: "nearest" });
  }, [highlight, open, listId]);

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || (event.key === "Enter" && event.repeat)) return;
    if (!open && (event.key === "ArrowDown" || event.key === "Enter")) {
      event.preventDefault();
      setOpen(true);
      return;
    }
    const canAdd = query.trim() && !hasExactMatch;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((h) => Math.min(h + 1, Math.max(0, options.length - (canAdd ? 0 : 1))));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      onEscape?.();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = options[highlight];
      if (target) {
        onSelect(target.id);
        setOpen(false);
        setQuery("");
      } else if (canAdd) handleOpenNewCustomer(query.trim());
    }
  }

  return (
    <div ref={rootRef} className="relative" data-customer-picker style={popoverWidth ? { width: popoverWidth } : undefined}>
      <div className="relative">
        <UserRound size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted" />
        <Input onBlur={(event) => { if (!rootRef.current?.contains(event.relatedTarget)) setOpen(false); }} id={inputId} ref={searchRef} value={open ? query : selected?.name ?? query}
          role="combobox" aria-describedby={describedBy} aria-invalid={invalid} aria-expanded={open} aria-autocomplete="list" aria-controls={open ? listId : undefined}
          aria-activedescendant={open && (options[highlight] || (query.trim() && !hasExactMatch)) ? `${listId}-${highlight}` : undefined}
          placeholder={inputLabel} aria-label={inputLabel} className="pl-9 pr-9"
          onFocus={() => { if (!creatingCustomer) setOpen(true); }}
          onChange={(event) => { setQuery(event.target.value); setHighlight(0); setOpen(true); }}
          onKeyDown={handleKey} />
        {allowClear && selected && (
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Clear customer ${selected.name}`}
            className="absolute right-1 top-1/2 -translate-y-1/2"
            onClick={() => { onSelect(null); setQuery(""); setOpen(false); }}>
            <X size={14} />
          </Button>
        )}
      </div>
      {open && !creatingCustomer && (
        <div className="absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-border bg-surface text-ink shadow-xl">
          <ul id={listId} role="listbox" aria-label={t("Customers", "ग्राहकहरू")} className="max-h-44 w-full overflow-y-auto p-1.5">
            {options.length === 0 && (
              <li className="px-3 py-3 text-sm text-muted-foreground">{t(`No customer matches “${query}”.`, `“${query}” सँग मिल्ने ग्राहक भेटिएन।`)}</li>
            )}
            {options.map((c, index) => (
              <li key={c.id} id={`${listId}-${index}`} role="option" aria-selected={index === highlight}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(event) => event.preventDefault()}
                  data-picker-option
                  onClick={() => {
                    onSelect(c.id);
                    setQuery("");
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
            {query.trim() && !hasExactMatch && (
              <li id={`${listId}-${options.length}`} role="option" aria-selected={highlight === options.length}>
                <button type="button" tabIndex={-1} onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setHighlight(options.length)} onClick={() => handleOpenNewCustomer(query.trim())}
                  className={cn("flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold",
                    highlight === options.length ? "bg-accent text-accent-foreground" : "text-brand-ink")}>
                  <UserPlus size={15} /> {t(`Add “${query.trim()}”`, `“${query.trim()}” थप्नुहोस्`)}
                </button>
              </li>
            )}
          </ul>
          {(draft.saved || newName) && <Button type="button" variant="ghost" onClick={() => {
            draft.resume(); setOpen(false); setCreatingCustomer(true);
            requestAnimationFrame(() => phoneRef.current?.focus());
          }}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
        </div>
      )}

      {creatingCustomer && (
        <div className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[min(42vh,22rem)] overflow-y-auto rounded-xl border border-border bg-surface p-3 shadow-xl"
          onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!savingCust) { setCreatingCustomer(false); searchRef.current?.focus(); } } }}>
          <h3 className="font-semibold">{t("New customer", "नयाँ ग्राहक")}</h3>
          <form onSubmit={handleSaveCustomer} className="space-y-3.5 py-2">
            <div className="space-y-2">
              <label htmlFor={`${listId}-newName`} className="block text-sm font-medium text-ink">
                {t("Customer Name", "ग्राहकको नाम")} *
              </label>
              <Input
                id={`${listId}-newName`}
                value={newName}
                onChange={(e) => draft.update({ ...draft.value, newName: e.target.value })}
                placeholder={t("e.g. Shyam Sundar, Maya Devi…", "जस्तै: श्याम सुन्दर, माया देवी…")}
                required
                className="h-10 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-2">
                <label htmlFor={`${listId}-newPhone`} className="block text-sm font-medium text-ink">
                  {t("Mobile Phone", "मोबाइल नम्बर")}
                </label>
                <Input
                  id={`${listId}-newPhone`}
                  value={newPhone}
                  onChange={(e) => draft.update({ ...draft.value, newPhone: e.target.value })}
                  placeholder="98XXXXXXXX"
                  ref={phoneRef}
                  type="tel"
                  required
                  className="h-10 text-sm"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor={`${listId}-newCreditLimit`} className="block text-sm font-medium text-ink">
                  {t("Credit Limit (रु.)", "उधारो सीमा (रु.)")}
                </label>
                <Input
                  id={`${listId}-newCreditLimit`}
                  value={newCreditLimit}
                  onChange={(e) => draft.update({ ...draft.value, newCreditLimit: e.target.value })}
                  placeholder="0 (Unlimited)"
                  type="number"
                  step="0.01"
                  min={0}
                  className="h-10 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor={`${listId}-newAddress`} className="block text-sm font-medium text-ink">
                {t("Address / Area / Tole", "ठेगाना / टोल / वडा")}
              </label>
              <Input
                id={`${listId}-newAddress`}
                value={newAddress}
                onChange={(e) => draft.update({ ...draft.value, newAddress: e.target.value })}
                placeholder={t("e.g. Ward 4, Chowk", "जस्तै: वडा ४, मिलन चोक")}
                className="h-10 text-sm"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => { setCreatingCustomer(false); searchRef.current?.focus(); }}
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
            </div>
          </form>
        </div>
      )}
    </div>
  );
}