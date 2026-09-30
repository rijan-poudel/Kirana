"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ChevronRight,
  ClipboardList,
  Package,
  PackagePlus,
  ReceiptText,
  ShoppingBasket,
  ShoppingCart,
  Truck,
  Warehouse,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { APP_LOCATION, APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; subLabel?: string; icon: LucideIcon; shortcut: string; exact: boolean };

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Billing",
    items: [
      { href: "/", label: "Counter", subLabel: "बिक्री", icon: ShoppingCart, shortcut: "1", exact: true },
    ],
  },
  {
    label: "Manage",
    items: [
      { href: "/inventory", label: "Stock", subLabel: "स्टक", icon: Package, shortcut: "2", exact: false },
      { href: "/khata", label: "Udharo Khata", subLabel: "खाता", icon: BookOpen, shortcut: "3", exact: false },
      { href: "/suppliers", label: "Suppliers", subLabel: "सप्लायर", icon: Warehouse, shortcut: "4", exact: false },
      { href: "/delivery", label: "Deliveries", subLabel: "डेलिभरी", icon: Truck, shortcut: "5", exact: false },
      { href: "/bills", label: "Bills & VAT", subLabel: "बिलहरू", icon: ReceiptText, shortcut: "6", exact: false },
      { href: "/reports", label: "Reports", subLabel: "रिपोर्ट", icon: BarChart3, shortcut: "7", exact: false },
      { href: "/reorder", label: "Reorder", subLabel: "पुनः अर्डर", icon: PackagePlus, shortcut: "8", exact: false },
      { href: "/count", label: "Stock Count", subLabel: "गणना", icon: ClipboardList, shortcut: "9", exact: false },
    ],
  },
];

function isActive(item: NavItem, pathname: string) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  // Clear optimistic active state once navigation completes
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  // Pre-warm all 9 app routes in browser idle time so transitions are instant
  useEffect(() => {
    const routes = NAV_GROUPS.flatMap((g) => g.items).map((i) => i.href);
    const timer = setTimeout(() => {
      for (const r of routes) {
        router.prefetch(r);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [router]);

  // Numbered screen shortcuts (1–9)
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='combobox']")) return;
      const item = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.shortcut === event.key);
      if (!item) return;
      event.preventDefault();
      if (!isActive(item, pathname)) {
        setPendingHref(item.href);
        router.push(item.href);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, pathname]);

  const targetPath = pendingHref ?? pathname;

  return (
    <>
      {/* ── Mobile: green top bar with horizontally scrolling nav ─────────── */}
      <header className="sticky top-0 z-40 border-b-2 border-sidebar-border bg-gradient-to-b from-sidebar-accent to-sidebar text-sidebar-foreground md:hidden">
        <div className="flex items-center gap-2.5 px-4 pt-3.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-fresh-leaf to-eager-green text-white shadow-md shadow-eager-green/30">
            <ShoppingBasket size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-base leading-tight font-extrabold">{APP_NAME}</p>
            <p className="truncate text-[11px] leading-tight text-sidebar-foreground/60">{APP_LOCATION}</p>
          </div>
          <span className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
            OFFLINE
          </span>
        </div>
        <nav className="flex gap-1.5 overflow-x-auto px-3 py-2 scrollbar-none">
          {NAV_GROUPS.flatMap((g) => g.items).map((item) => {
            const active = isActive(item, targetPath);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => {
                  if (!isActive(item, pathname)) setPendingHref(item.href);
                }}
                onMouseEnter={() => router.prefetch(item.href)}
                onTouchStart={() => router.prefetch(item.href)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                  active
                    ? "bg-eager-green text-white shadow-md shadow-eager-green/25"
                    : "bg-sidebar-accent/70 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white",
                )}
              >
                <Icon size={14} className={active ? "text-white" : "text-sidebar-foreground/60"} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      {/* ── Desktop: deep-pine rail (the frame the page floats on) ──────── */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-gradient-to-b from-sidebar-accent via-sidebar to-[#071711] text-sidebar-foreground md:flex">
        <div className="flex items-center gap-3 px-4 pt-6 pb-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-fresh-leaf to-eager-green text-white shadow-lg shadow-eager-green/30">
            <ShoppingBasket size={22} />
          </span>
          <div className="min-w-0">
            <p className="truncate font-heading text-lg leading-tight font-extrabold tracking-tight">{APP_NAME}</p>
            <p className="truncate text-xs leading-tight text-sidebar-foreground/60">{APP_LOCATION}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-1.5 text-[11px] font-extrabold tracking-widest text-sidebar-foreground/45 uppercase">
                {group.label}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const active = isActive(item, targetPath);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => {
                        if (!isActive(item, pathname)) setPendingHref(item.href);
                      }}
                      onMouseEnter={() => router.prefetch(item.href)}
                      onTouchStart={() => router.prefetch(item.href)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold transition-all outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
                        active
                          ? "bg-eager-green font-extrabold text-white shadow-lg shadow-eager-green/25"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white",
                      )}
                    >
                      <Icon
                        size={19}
                        className={cn(
                          "shrink-0 transition-transform group-hover:scale-105",
                          active ? "text-white" : "text-sidebar-foreground/60 group-hover:text-white",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate leading-tight">{item.label}</span>
                        {item.subLabel && (
                          <span
                            className={cn(
                              "block text-[10px] leading-none opacity-60 font-normal",
                              active ? "text-white" : "text-sidebar-foreground/50",
                            )}
                          >
                            {item.subLabel}
                          </span>
                        )}
                      </div>
                      <kbd
                        className={cn(
                          "ml-auto flex h-5 min-w-5 items-center justify-center rounded px-1 text-[10px] font-mono font-bold",
                          active
                            ? "bg-white/20 text-white"
                            : "border border-sidebar-border bg-sidebar-accent/60 text-sidebar-foreground/60",
                        )}
                        title={`Press ${item.shortcut} on keyboard`}
                      >
                        {item.shortcut}
                      </kbd>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-sidebar-border/60 px-4 py-3.5">
          {/* The rail's little glow card — the shop's version of a promo tile */}
          <div className="flex items-center gap-2.5 rounded-xl border border-sidebar-border/70 bg-gradient-to-br from-eager-green/30 via-sidebar-accent/50 to-sidebar-accent px-3 py-2.5">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-fresh-leaf opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-fresh-leaf" />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] font-extrabold">Offline-first</p>
              <p className="truncate text-[10px] text-sidebar-foreground/55">Data lives on this PC</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}