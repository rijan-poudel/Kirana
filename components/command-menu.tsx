"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import {
  BarChart3,
  BookUser,
  ClipboardList,
  Package,
  PackagePlus,
  ReceiptText,
  Search,
  ShoppingCart,
  Store,
  Truck,
  Warehouse,
} from "lucide-react";
import { APP_LOCATION, APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

const GROUPS = [
  {
    label: "Billing",
    items: [
      { id: "counter", href: "/", en: "Counter", ne: "काउन्टर", hint: "Scan, search & checkout [1]", icon: ShoppingCart },
    ],
  },
  {
    label: "Manage",
    items: [
      { id: "stock", href: "/inventory", en: "Stock", ne: "स्टक", hint: "Products, purchases & levels [2]", icon: Package },
      { id: "khata", href: "/khata", en: "Udharo Khata", ne: "खाता", hint: "Credit balances & payments [3]", icon: BookUser },
      { id: "suppliers", href: "/suppliers", en: "Suppliers", ne: "सप्लायर", hint: "Vendors & payables [4]", icon: Warehouse },
      { id: "delivery", href: "/delivery", en: "Deliveries", ne: "डेलिभरी", hint: "Wholesale dispatches [5]", icon: Truck },
      { id: "bills", href: "/bills", en: "Bills & VAT", ne: "बिलहरू", hint: "Vendor bills, QR records & input VAT [6]", icon: ReceiptText },
      { id: "reports", href: "/reports", en: "Reports", ne: "रिपोर्ट", hint: "Day & range reports, CSV, backups & phone QR [7]", icon: BarChart3 },
      { id: "reorder", href: "/reorder", en: "Reorder Sheet", ne: "पुनः अर्डर", hint: "Low stock with suggested order quantities [8]", icon: PackagePlus },
      { id: "count", href: "/count", en: "Stock Count", ne: "गणना", hint: "Walk the shelves and count what is there [9]", icon: ClipboardList },
    ],
  },
] as const;

export function CommandMenu() {
  const router = useRouter();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Jump to a screen"
      contentClassName="fixed inset-x-0 top-[10vh] z-[60] mx-auto flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl shadow-black/10"
      overlayClassName="fixed inset-0 z-[60] bg-foreground/40 backdrop-blur-[2px]"
    >
      <div className="flex items-center gap-2 border-b border-border px-4">
        <Search size={18} className="shrink-0 text-muted-foreground" />
        <Command.Input
          placeholder={`Go to a screen… (${APP_NAME})`}
          className="h-14 w-full bg-transparent text-base placeholder:text-muted-foreground focus:outline-none"
        />
        <kbd className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs font-bold text-muted-foreground">
          ESC
        </kbd>
      </div>

      <Command.List className="max-h-[50vh] overflow-y-auto p-2">
        <Command.Empty className="px-4 py-8 text-center text-sm text-muted-foreground">
          No screens match — try “stock” or “khata”.
        </Command.Empty>

        {GROUPS.map((group) => (
          <Command.Group key={group.label} heading={group.label}>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <Command.Item
                  key={item.id}
                  value={`${t(item.en, item.ne)} ${item.hint}`}
                  onMouseEnter={() => router.prefetch(item.href)}
                  onSelect={() => {
                    setOpen(false);
                    router.push(item.href);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground",
                  )}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-eager-green/10 text-eager-green ring-1 ring-eager-green/15">
                    <Icon size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{t(item.en, item.ne)}</span>
                    <span className="block text-xs text-muted-foreground">{item.hint}</span>
                  </span>
                </Command.Item>
              );
            })}
          </Command.Group>
        ))}

        <div className="flex items-center justify-between border-t border-border px-3.5 py-2.5">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Store size={12} /> {APP_NAME} · {APP_LOCATION}
          </span>
          <span className="text-xs font-medium text-muted-foreground">
            Press 1–9 anywhere, or ↑↓ Enter
          </span>
        </div>
      </Command.List>
    </Command.Dialog>
  );
}