"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

export interface SubNavItem {
  href: string;
  labelEn: string;
  labelNe: string;
  icon?: LucideIcon;
  badge?: string | number;
}

export function SubNav({ items }: { items: SubNavItem[] }) {
  const pathname = usePathname();
  const { lang } = useLanguage();

  return (
    <nav aria-label="Secondary navigation" className="mb-6 flex flex-wrap items-center gap-1.5">
      <div className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted/60 p-1">
        {items.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group relative inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150",
                active
                  ? "bg-accent text-accent-foreground shadow-xs font-bold"
                  : "text-ink-muted hover:bg-surface hover:text-ink"
              )}
            >
              {Icon && (
                <Icon
                  className={cn(
                    "h-3.5 w-3.5 transition-colors",
                    active ? "text-accent-foreground" : "text-ink-muted group-hover:text-ink"
                  )}
                />
              )}
              <span>{lang === "ne" ? item.labelNe : item.labelEn}</span>
              {item.badge !== undefined && (
                <span
                  className={cn(
                    "inline-flex items-center justify-center rounded-full px-1.5 py-0.2 text-[10px] font-mono",
                    active
                      ? "bg-accent-foreground/15 text-accent-foreground font-bold"
                      : "bg-surface text-ink-muted group-hover:bg-border"
                  )}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function InventorySubNav({
  reorderCount,
  countActive,
}: {
  reorderCount?: number;
  countActive?: boolean;
}) {
  return (
    <SubNav
      items={[
        { href: "/inventory", labelEn: "Stock & Inventory", labelNe: "सामान तथा मौज्दात" },
        { href: "/count", labelEn: "Count Sheet", labelNe: "भौतिक गणना", badge: countActive ? "•" : undefined },
        { href: "/reorder", labelEn: "Reorder Sheet", labelNe: "पुनः अर्डर पाना", badge: reorderCount },
      ]}
    />
  );
}

export function SuppliersSubNav({ vatBillCount }: { vatBillCount?: number }) {
  return (
    <SubNav
      items={[
        { href: "/suppliers", labelEn: "Suppliers & Khata", labelNe: "सप्लायर तथा खरिद" },
        { href: "/bills", labelEn: "Vendor Bills & VAT", labelNe: "खरिद बिल तथा भ्याट", badge: vatBillCount },
      ]}
    />
  );
}
