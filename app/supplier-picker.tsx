"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Loader2, Plus, Search, Store, Truck, X } from "lucide-react";
import { toast } from "sonner";
import type { SupplierOption } from "@/lib/types";
import { formatNPR } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { createSupplier } from "@/actions/shop-actions";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { Input } from "@/components/ui/input";

/**
 * Searchable supplier picker ("command palette" style, same shape as the
 * customer picker). Typing filters by name or phone, arrows + Enter select,
 * Escape closes. Because most purchases come from a vendor the shop already
 * uses but has not saved yet, an unmatched name creates the supplier inline in
 * the same breath rather than sending the user to another screen.
 */
export default function SupplierPicker({
  suppliers,
  selectedId,
  onSelect,
  onSupplierCreated,
  label = "No supplier",
  className,
}: {
  suppliers: SupplierOption[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Lets the caller learn about a supplier created inline, e.g. to refresh its list. */
  onSupplierCreated?: (supplier: SupplierOption) => void;
  label?: string;
  className?: string;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [creating, setCreating] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = suppliers.find((s) => s.id === selectedId) ?? null;

  const options = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return suppliers;
    return suppliers.filter(
      (s) => s.name.toLowerCase().includes(term) || (s.phone ?? "").toLowerCase().includes(term),
    );
  }, [suppliers, query]);

  const term = query.trim();
  const exactMatch = term.length > 0 && options.some((o) => o.name.toLowerCase() === term.toLowerCase());
  // The "create" row is only offered when it won't shadow a real supplier.
  const canCreate = term.length > 0 && !exactMatch && !creating;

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

  async function createInline() {
    const name = term.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const response = await createSupplier({ name });
      if (!response.ok) {
        toast.error(response.error);
        return;
      }
      onSelect(response.data.id);
      onSupplierCreated?.({ id: response.data.id, name, phone: null, balance: 0 });
      setOpen(false);
      toast.success(t(`${name} added to suppliers.`, `${name} सप्लायरमा थपियो.`));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCreating(false);
    }
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((h) => Math.min(h + 1, Math.max(options.length - 1, 0)));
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
      } else if (canCreate) {
        void createInline();
      }
    }
  }

  return (
    <div ref={rootRef} className={cn("relative", className)} data-supplier-picker>
      {selected && (
        <button
          type="button"
          aria-label={`Clear supplier ${selected.name}`}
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
        aria-label={selected ? `Supplier: ${selected.name}` : label}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
          selected
            ? "border-primary/40 bg-primary/5 text-foreground hover:bg-primary/10"
            : "border-border bg-background text-muted-foreground hover:bg-muted",
        )}
      >
        <Truck size={16} className="shrink-0" />
        {selected ? (
          <span className="min-w-0 flex-1 text-left">
            <span className="block truncate font-semibold text-foreground">{selected.name}</span>
            {selected.balance > 0 && (
              <span className="block truncate text-xs text-muted-foreground mt-0.5">
                {t("owes", "तिर्नु बाँकी")} <Amount value={selected.balance} size="xs" color="warning" weight="bold" />
              </span>
            )}
          </span>
        ) : (
          <span className="min-w-0 flex-1 text-left">{label}</span>
        )}
        <ChevronDown size={16} className={cn("shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 min-w-[280px] overflow-hidden rounded-xl border border-border bg-surface dark:bg-surface-elevated text-ink shadow-lg">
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
              placeholder={t("Search a supplier, or type a new name…", "सप्लायर खोज्नुहोस् वा नयाँ नाम टाइप गर्नुहोस्…")}
          aria-label={t("Search a supplier, or type a new name", "सप्लायर खोज्नुहोस् वा नयाँ नाम टाइप गर्नुहोस्")}
              className="h-9 pl-8 [&::-webkit-search-cancel-button]:hidden"
              role="combobox"
              aria-expanded
            />
          </div>
          <ul role="listbox" className="max-h-64 w-full overflow-y-auto p-1.5">
            {options.length === 0 && !canCreate && (
              <li className="px-3 py-3 text-sm text-muted-foreground">Type a name to add a new supplier.</li>
            )}
            {options.map((s, index) => (
              <li key={s.id} role="option" aria-selected={index === highlight}>
                <button
                  type="button"
                  data-picker-option
                  onClick={() => {
                    onSelect(s.id);
                    setOpen(false);
                  }}
                  onMouseEnter={() => setHighlight(index)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm",
                    index === highlight && "bg-accent text-accent-foreground",
                  )}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted">
                    <Store size={13} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.name}</span>
                    {s.phone && <span className="block truncate text-xs text-muted-foreground">{s.phone}</span>}
                  </span>
                  {s.balance > 0.01 && (
                    <span className="shrink-0 text-xs">
                      <span className="text-muted-foreground mr-1">Due</span>
                      <Amount value={s.balance} size="xs" color="warning" weight="bold" />
                    </span>
                  )}
                  {s.balance < -0.01 && (
                    <span className="shrink-0 text-xs">
                      <span className="text-muted-foreground mr-1">Adv</span>
                      <Amount value={-s.balance} size="xs" color="success" weight="bold" />
                    </span>
                  )}
                </button>
              </li>
            ))}
            {canCreate && (
              <li className="border-t border-border pt-1.5">
                <button
                  type="button"
                  onClick={() => void createInline()}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-primary hover:bg-accent"
                >
                  {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} {t("Add", "थप्नुहोस्")} “{term}” {t("as a supplier", "सप्लायरको रूपमा")}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
