"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { pillControl, pillTrack } from "@/lib/pill-styles";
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
  const { lang, t } = useLanguage();

  return (
    <nav aria-label={t("Secondary navigation", "दोस्रो नेभिगेसन")} className="mb-4 max-w-full">
      <div className={cn("inline-flex max-w-full flex-wrap items-center", pillTrack, "border border-border bg-surface")}>
        {items.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          // Fetch a fresh stock ledger on entry, including before hydration.
          const NavLink = item.href === "/inventory/history" ? "a" : Link;
          return (
            <NavLink
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative inline-flex items-center gap-2 transition-colors duration-150",
                pillControl,
                active
                  ? "selected-pill"
                  : "text-ink-muted hover:bg-brand-soft hover:text-ink"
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
                    "inline-flex items-center justify-center rounded-full px-1.5 py-0.2 text-xs font-mono",
                    active
                      ? "bg-surface/60 text-accent-foreground font-bold"
                      : "bg-surface text-ink-muted group-hover:bg-brand-soft"
                  )}
                >
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

export function InventorySubNav() {
  const planning = usePathname().startsWith("/reorder");
  return (
    <SubNav
      items={[
        { href: "/inventory/overview", labelEn: "Overview", labelNe: "स्टक अवस्था" },
        { href: "/inventory", labelEn: "View stock", labelNe: "सामान तथा मौज्दात" },
        { href: "/inventory/move", labelEn: "Stock movement", labelNe: "दाखिला तथा निकासा" },
        { href: "/inventory/history", labelEn: "Stock history", labelNe: "स्टक इतिहास" },
        { href: "/count", labelEn: "Count stock", labelNe: "भौतिक गणना" },
        ...(planning ? [
          { href: "/reorder", labelEn: "Plan a reorder", labelNe: "पुनः अर्डर पाना" },
          { href: "/reorder/orders", labelEn: "Supplier orders", labelNe: "सप्लायर अर्डर" },
        ] : []),
      ]}
    />
  );
}
