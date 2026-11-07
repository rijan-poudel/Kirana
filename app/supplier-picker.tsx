"use client";

import { useId, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown, Loader2, Truck, X } from "lucide-react";
import { toast } from "sonner";
import type { SupplierOption } from "@/lib/types";
import { Amount } from "@/components/ui/amount";
import { Button } from "@/components/ui/button";
import { createSupplier } from "@/actions/shop-actions";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { Input } from "@/components/ui/input";

export default function SupplierPicker({
  suppliers, selectedId, onSelect, onSupplierCreated, label = "Choose supplier", className,
}: {
  suppliers: SupplierOption[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onSupplierCreated?: (supplier: SupplierOption) => void;
  label?: string;
  className?: string;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<SupplierOption[]>([]);
  const all = [...suppliers, ...created.filter((item) => !suppliers.some((supplier) => supplier.id === item.id))];
  const selected = all.find((supplier) => supplier.id === selectedId) ?? null;
  const term = query.trim().toLowerCase();
  const options = all.filter((supplier) => supplier.name.toLowerCase().includes(term) || supplier.phone?.includes(term));
  const exact = options.findIndex((supplier) => supplier.name.toLowerCase() === term);
  if (exact > 0) options.unshift(...options.splice(exact, 1));
  const canCreate = Boolean(term && exact === -1);
  const createOption: SupplierOption = { id: "__new__", name: query.trim(), phone: null, balance: 0 };
  const items = [...options, ...(canCreate ? [createOption] : [])];

  async function choose(supplier: SupplierOption | null) {
    if (!supplier || creating) return;
    if (supplier.id !== "__new__") {
      onSelect(supplier.id);
      setQuery("");
      setOpen(false);
      return;
    }
    setCreating(true);
    try {
      const result = await createSupplier({ name: supplier.name });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const item = { ...supplier, id: result.data.id };
      setCreated((current) => [...current, item]);
      onSupplierCreated?.(item);
      onSelect(item.id);
      setQuery("");
      setOpen(false);
      toast.success(t(`${supplier.name} added to suppliers.`, `${supplier.name} सप्लायरमा थपियो।`));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Combobox.Root<SupplierOption> items={items} value={selected} inputValue={open ? query : selected?.name ?? ""}
      open={open} onOpenChange={(next) => { if (!creating) { setOpen(next); if (!next) setQuery(""); } }}
      onInputValueChange={(next, details) => { if (details.reason === "input-change") setQuery(next); }}
      itemToStringLabel={(item) => item.name} isItemEqualToValue={(a, b) => a.id === b.id}
      filter={null} autoHighlight onValueChange={(item) => void choose(item)} disabled={creating}>
      <Combobox.InputGroup className={cn("relative", className)} data-supplier-picker>
        <Truck size={16} className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-ink-muted" />
        <Combobox.Input id={id} aria-label={label} placeholder={label} render={<Input className="pl-9 pr-16" />} />
        {selected && <Button type="button" variant="ghost" size="icon-sm" className="absolute right-8 top-1/2 -translate-y-1/2"
          aria-label={`Clear supplier ${selected.name}`} disabled={creating} onClick={() => { onSelect(null); setQuery(""); }}>
          <X size={14} />
        </Button>}
        <Combobox.Trigger tabIndex={-1} aria-label={t("Show suppliers", "सप्लायर देखाउनुहोस्")}
          className="absolute inset-y-0 right-0 grid w-9 place-items-center text-ink-muted">
          {creating ? <Loader2 size={16} className="animate-spin" /> : <ChevronDown size={16} />}
        </Combobox.Trigger>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={5} className="z-[60] w-(--anchor-width)">
          <Combobox.Popup className="max-h-[min(18rem,var(--available-height))] overflow-auto rounded-xl border border-border bg-surface p-1 shadow-lg">
            <Combobox.Empty className="px-3 py-2 text-sm text-ink-muted">{t("Type a supplier name", "सप्लायरको नाम लेख्नुहोस्")}</Combobox.Empty>
            <Combobox.List>
              {(supplier: SupplierOption) => (
                <Combobox.Item key={supplier.id} value={supplier} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-ink data-highlighted:bg-accent data-highlighted:text-accent-foreground">
                  <span>{supplier.id === "__new__" ? t(`Add “${supplier.name}”`, `“${supplier.name}” थप्नुहोस्`) : supplier.name}</span>
                  {supplier.balance > 0 && <Amount value={supplier.balance} size="xs" color="warning" />}
                  {supplier.balance < 0 && <Amount value={-supplier.balance} size="xs" color="success" />}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
