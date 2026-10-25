"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  BarChart3,
  Barcode,
  Bell,
  BookUser,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock,
  Compass,
  Download,
  Languages,
  Laptop,
  Moon,
  Package,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Volume2,
  VolumeX,
  Sun,
  Truck,
  Warehouse,
  Wifi,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { APP_LOCATION, APP_NAME, APP_VERSION } from "@/lib/constants";
import { isScanSoundOn, setScanSound, subscribeScanSound } from "@/lib/scan-sound";
import { getStoreCurrentDateHeader } from "@/lib/nepali-date";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { ShiftDialog } from "@/components/shifts/shift-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface NavItem {
  href: string;
  label: string;
  subLabel: string;
  icon: LucideIcon;
  shortcut: string;
  exact?: boolean;
}

// No Dashboard here on purpose: the counter is the shop's workday surface and
// its analytics live in Reports (Overview tab), where the owner looks after
// close. Kept out of the bar so billing stays one glance, not seven.
export const MAIN_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Counter", subLabel: "बिक्री", icon: ShoppingCart, shortcut: "1", exact: true },
  { href: "/khata", label: "Khata", subLabel: "उधारो", icon: BookUser, shortcut: "2" },
  { href: "/inventory", label: "Stock", subLabel: "स्टक", icon: Package, shortcut: "3" },
  { href: "/suppliers", label: "Suppliers", subLabel: "खरिद", icon: Warehouse, shortcut: "4" },
  { href: "/delivery", label: "Deliveries", subLabel: "डेलिभरी", icon: Truck, shortcut: "5" },
  { href: "/reports", label: "Reports", subLabel: "हिसाब", icon: BarChart3, shortcut: "6" },
];

export function isNavActive(item: NavItem, pathname: string) {
  if (item.href === "/inventory") {
    return pathname === "/inventory" || pathname === "/count" || pathname === "/reorder";
  }
  if (item.href === "/suppliers") {
    return pathname === "/suppliers" || pathname === "/bills";
  }
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, setLang, t } = useLanguage();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [scanSoundOn, setScanSoundOnState] = useState(true);

  useEffect(() => {
    setMounted(true);
  }, []);

  const storeDate = useMemo(() => {
    if (!mounted) return { bsDate: "", adDate: "", combined: "" };
    return getStoreCurrentDateHeader(lang);
  }, [mounted, lang]);

  // Scan-beep preference (shared with the counter's scanner via lib/scan-sound)
  useEffect(() => {
    setScanSoundOnState(isScanSoundOn());
    return subscribeScanSound(setScanSoundOnState);
  }, []);

  // Close profile popover on navigation
  useEffect(() => {
    setProfileOpen(false);
  }, [pathname]);

  // Pre-warm routes in idle time for instant transitions
  useEffect(() => {
    const routes = MAIN_NAV_ITEMS.map((i) => i.href).concat(["/count", "/reorder", "/bills"]);
    const timer = setTimeout(() => {
      for (const r of routes) {
        router.prefetch(r);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [router]);

  // Numbered screen keyboard shortcuts (1–6).
  // Scanner barcode protection: single tap navigates, rapid stream is ignored.
  const digitNavTimer = useRef<number | null>(null);

  useEffect(() => {
    function cancelPendingDigitNav() {
      if (digitNavTimer.current !== null) {
        window.clearTimeout(digitNavTimer.current);
        digitNavTimer.current = null;
      }
    }

    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        cancelPendingDigitNav();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
          cancelPendingDigitNav();
          return;
        }
      }

      const match = MAIN_NAV_ITEMS.find((item) => item.shortcut === event.key);
      if (match) {
        cancelPendingDigitNav();
        digitNavTimer.current = window.setTimeout(() => {
          digitNavTimer.current = null;
          router.push(match.href);
        }, 120);
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      cancelPendingDigitNav();
    };
  }, [router]);

  // Command palette opener shortcut helper
  function openCommandMenu() {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
  }

  function openShortcutHelp() {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true }));
  }

  const [alerts, setAlerts] = useState<{
    lowStockCount: number;
    expiringCount: number;
    khataExceededCount: number;
    overduePayablesCount: number;
    overduePayablesAmount?: number;
    backupOverdue: boolean;
    backupCritical7Days?: boolean;
    hoursSinceBackup: number | null;
    daysSinceBackup?: number | null;
    totalAlerts: number;
  }>({
    lowStockCount: 0,
    expiringCount: 0,
    khataExceededCount: 0,
    overduePayablesCount: 0,
    overduePayablesAmount: 0,
    backupOverdue: false,
    backupCritical7Days: false,
    hoursSinceBackup: null,
    daysSinceBackup: null,
    totalAlerts: 0,
  });

  useEffect(() => {
    async function loadAlerts() {
      try {
        const res = await fetch("/api/alerts");
        const data = await res.json();
        if (data.ok) {
          setAlerts(data);
        }
      } catch {
        // best effort
      }
    }
    loadAlerts();
    const interval = setInterval(loadAlerts, 60000);
    return () => clearInterval(interval);
  }, [pathname]);

  const isCounter = pathname === "/";

  return (
    <div
      className={cn(
        "flex flex-col bg-canvas text-ink antialiased w-full max-w-full overflow-x-clip",
        isCounter
          ? "min-h-screen md:h-[100dvh] md:max-h-[100dvh] md:overflow-hidden"
          : "min-h-screen"
      )}
    >
      {/* ── TOP NAVIGATION BAR (Borderless, Apple-Grade Aesthetics) ── */}
      <header className={cn("sticky top-0 z-30 w-full bg-canvas/80 backdrop-blur-xl transition-colors border-0 outline-none shrink-0", isCounter ? "py-0" : "")}>
        <div className={cn("mx-auto flex w-full max-w-[1520px] items-center justify-between px-3 sm:px-6 lg:px-8 min-w-0", isCounter ? "py-1.5 sm:py-2" : "py-2.5 sm:py-3")}>
          {/* Left: Store Logo & Nepali BS Date */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/"
              className="group relative flex h-10.5 w-10.5 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-2xl bg-brand text-accent shadow-xs transition-all duration-200 hover:scale-[1.03] hover:opacity-95 active:scale-95 outline-none"
              title={`${APP_NAME} (${APP_LOCATION})`}
              aria-label={`${APP_NAME} Home`}
            >
              <Store className="h-5 w-5 transition-transform duration-200 group-hover:scale-105" />
            </Link>
            {mounted && storeDate.bsDate ? (
              <div className="hidden md:flex flex-col min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink leading-tight">
                  <Calendar className="h-3.5 w-3.5 text-brand shrink-0" />
                  <span className="truncate">{storeDate.bsDate}</span>
                  <span className="rounded bg-brand/10 text-brand px-1 py-0.2 text-[10px] font-bold">BS</span>
                </div>
                <span className="text-[11px] text-ink-muted leading-tight truncate">{storeDate.adDate}</span>
              </div>
            ) : null}
          </div>

          {/* Right: Items (Counter, Dashboard, etc.) + Profile Icon */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Desktop Nav Items (Clean, Apple-grade, comfortable height) */}
            <nav className="hidden lg:flex items-center gap-1.5 xl:gap-2 min-w-0">
              {MAIN_NAV_ITEMS.map((item) => {
                const active = isNavActive(item, pathname);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "group relative flex h-10.5 sm:h-11 items-center gap-2 rounded-full px-3.5 xl:px-4 text-[13px] xl:text-sm font-medium transition-all duration-150 shrink-0 outline-none",
                      active
                        ? "bg-brand text-brand-foreground shadow-xs font-semibold"
                        : "text-ink-muted hover:bg-surface/80 dark:hover:bg-surface-elevated/80 hover:text-ink active:scale-[0.98]"
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0 transition-colors", active ? "text-accent" : "text-ink-muted group-hover:text-ink")} />
                    {/* Devanagari reads smaller than Latin at equal px — bump it
                        so both languages sit at the same optical size, and keep
                        pills nowrap so switching never reflows the bar. */}
                    <span
                      className={cn(
                        "whitespace-nowrap",
                        lang === "ne" ? "text-[14px] xl:text-[15px] leading-none" : "leading-none"
                      )}
                    >
                      {lang === "ne" ? item.subLabel : item.label}
                    </span>
                    <span
                      className={cn(
                        "hidden 2xl:flex h-5 w-5 items-center justify-center rounded-full text-xs font-mono font-semibold",
                        active
                          ? "bg-white/20 text-brand-foreground"
                          : "bg-surface-muted text-ink-muted/80 group-hover:bg-surface"
                      )}
                    >
                      {item.shortcut}
                    </span>
                  </Link>
                );
              })}
            </nav>

            {/* Profile Icon with Comprehensive Control Popup */}
            <Popover open={profileOpen} onOpenChange={setProfileOpen}>
              <PopoverTrigger
                className={cn(
                  "relative flex h-10.5 w-10.5 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-surface hover:bg-surface-elevated text-ink transition-all duration-150 hover:scale-[1.02] active:scale-95 outline-none cursor-pointer",
                  profileOpen && "bg-surface-elevated shadow-xs ring-2 ring-brand/30"
                )}
                title={lang === "ne" ? "प्रोफाइल तथा सेटिङ" : "Profile & Quick Settings"}
                aria-label="Profile and quick settings"
              >
                <div className="flex h-8.5 w-8.5 items-center justify-center rounded-full bg-brand text-accent font-heading font-bold text-xs sm:text-sm shadow-2xs">
                  M
                </div>
                {alerts.totalAlerts > 0 ? (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-status-danger-text px-1 text-xs font-bold text-white shadow-2xs ring-2 ring-canvas animate-pulse">
                    {alerts.totalAlerts}
                  </span>
                ) : (
                  <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-canvas" />
                )}
              </PopoverTrigger>

              <PopoverContent
                align="end"
                side="bottom"
                sideOffset={10}
                className="w-[360px] max-w-[calc(100vw-24px)] rounded-3xl border border-border/80 bg-surface/95 dark:bg-surface-elevated/95 p-4 shadow-2xl backdrop-blur-2xl text-ink outline-none"
              >
                {/* 1. Shop / Profile Header */}
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-accent font-heading font-bold text-base shadow-xs">
                      M
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="font-heading text-sm font-bold tracking-tight text-ink truncate">
                          {lang === "ne" ? "मिलन किराना" : APP_NAME}
                        </h4>
                        <span className="rounded-full bg-brand/10 text-brand px-2 py-0.5 text-xs font-bold">
                          POS
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted truncate">
                        {lang === "ne" ? "गैंडाकोट-१" : APP_LOCATION} • v{APP_VERSION}
                      </p>
                      {mounted && storeDate.combined && (
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-brand font-medium">
                          <Calendar className="h-3 w-3 shrink-0" />
                          <span className="truncate">{storeDate.combined}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded-full bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>{lang === "ne" ? "सक्रिय" : "Online"}</span>
                  </div>
                </div>

                {/* 2. Quick Action Toggles (Search, Language, Theme, Scan Sound) */}
                <div className="grid grid-cols-4 gap-2 py-3 border-b border-border/60">
                  {/* Search */}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      openCommandMenu();
                    }}
                    className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-surface-muted/70 hover:bg-surface-muted p-2.5 text-center transition-all duration-150 active:scale-95 cursor-pointer outline-none"
                    title="Quick Search (⌘K)"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink-muted group-hover:text-brand shadow-2xs">
                      <Search className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-ink">
                      {lang === "ne" ? "खोज्नुहोस्" : "Search"}
                    </span>
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-xs font-mono text-ink-muted">
                      ⌘K
                    </span>
                  </button>

                  {/* Language */}
                  <button
                    type="button"
                    onClick={() => setLang(lang === "en" ? "ne" : "en")}
                    className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-surface-muted/70 hover:bg-surface-muted p-2.5 text-center transition-all duration-150 active:scale-95 cursor-pointer outline-none"
                    title="Switch Language / भाषा फेर्नुहोस्"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink-muted group-hover:text-brand shadow-2xs">
                      <span className="text-xs font-bold text-brand">{lang === "en" ? "ने" : "EN"}</span>
                    </div>
                    <span className="text-xs font-semibold text-ink">
                      {lang === "ne" ? "भाषा" : "Language"}
                    </span>
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                      {lang === "en" ? "English" : "नेपाली"}
                    </span>
                  </button>

                  {/* Theme Switcher */}
                  <button
                    type="button"
                    onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                    aria-label="Toggle theme"
                    className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-surface-muted/70 hover:bg-surface-muted p-2.5 text-center transition-all duration-150 active:scale-95 cursor-pointer outline-none"
                    title="Toggle Theme"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink-muted group-hover:text-amber-500 shadow-2xs">
                      {mounted && resolvedTheme === "dark" ? (
                        <Sun className="h-4 w-4 text-amber-400" />
                      ) : (
                        <Moon className="h-4 w-4 text-ink-muted" />
                      )}
                    </div>
                    <span className="text-xs font-semibold text-ink">
                      {mounted && resolvedTheme === "dark" ? (lang === "ne" ? "लाइट" : "Light") : (lang === "ne" ? "डार्क" : "Dark")}
                    </span>
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                      Theme
                    </span>
                  </button>

                  {/* Scan Sound — the counter's beep toggle lives here, not on the billing screen */}
                  <button
                    type="button"
                    onClick={() => setScanSound(!scanSoundOn)}
                    aria-label="Toggle scan sound"
                    aria-pressed={scanSoundOn}
                    className={cn(
                      "group flex flex-col items-center justify-center gap-1.5 rounded-2xl p-2.5 text-center transition-all duration-150 active:scale-95 cursor-pointer outline-none",
                      scanSoundOn
                        ? "bg-brand/10 hover:bg-brand/15"
                        : "bg-surface-muted/70 hover:bg-surface-muted"
                    )}
                    title={scanSoundOn ? "Scan beep: ON" : "Scan beep: OFF"}
                  >
                    <div
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-full shadow-2xs",
                        scanSoundOn ? "bg-brand text-accent" : "bg-surface text-ink-muted group-hover:text-brand"
                      )}
                    >
                      {scanSoundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                    </div>
                    <span className="text-xs font-semibold text-ink">
                      {lang === "ne" ? "साउन्ड" : "Sound"}
                    </span>
                    <span className={cn(
                      "rounded-md px-1.5 py-0.5 text-xs font-medium",
                      scanSoundOn ? "bg-brand/15 text-brand" : "bg-surface text-ink-muted"
                    )}>
                      {scanSoundOn ? (lang === "ne" ? "चालु" : "On") : (lang === "ne" ? "बन्द" : "Off")}
                    </span>
                  </button>
                </div>

                {/* 3. System Alerts & Health */}
                <div className="py-2.5 border-b border-border/60">
                  <div className="flex items-center justify-between mb-1.5 px-0.5">
                    <span className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                      {lang === "ne" ? "सूचना तथा अलर्ट" : "Alerts & Health"}
                    </span>
                    {alerts.totalAlerts > 0 ? (
                      <span className="rounded-full bg-status-danger-bg text-status-danger-text px-2 py-0.5 text-xs font-bold">
                        {alerts.totalAlerts}{" "}
                        {lang === "ne"
                          ? "सक्रिय अलर्ट"
                          : alerts.totalAlerts === 1
                            ? "active alert"
                            : "active alerts"}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                        <ShieldCheck className="h-3 w-3" />
                        {lang === "ne" ? "सबै सामान्य" : "All Normal"}
                      </span>
                    )}
                  </div>

                  {alerts.totalAlerts > 0 ? (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5 text-xs">
                      {/* Critical 7-day backup */}
                      {alerts.backupCritical7Days ? (
                        <div className="rounded-xl border border-danger/40 bg-status-danger-bg p-2 text-status-danger-text">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-danger mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <p className="font-bold text-xs text-danger">
                                {lang === "ne" ? "अति जरुरी: ७ दिनदेखि ब्याकअप छैन!" : "CRITICAL: No backup in 7+ days!"}
                              </p>
                              <a
                                href="/api/backup"
                                download
                                className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-danger text-white px-2 py-0.5 text-xs font-bold shadow-2xs"
                              >
                                <Download className="h-3 w-3" />
                                <span>{lang === "ne" ? "ब्याकअप डाउनलोड" : "Backup Now"}</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      ) : alerts.backupOverdue ? (
                        <div className="rounded-xl border border-amber-200 bg-status-warning-bg p-2 text-status-warning-text">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <p className="font-bold text-xs">
                                {lang === "ne" ? "डाटाबेस ब्याकअप आवश्यक!" : "Database Backup Overdue"}
                              </p>
                              <a
                                href="/api/backup"
                                download
                                className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-600 text-white px-2 py-0.5 text-xs font-bold shadow-2xs"
                              >
                                <Download className="h-3 w-3" />
                                <span>{lang === "ne" ? "ब्याकअप डाउनलोड" : "Backup Now"}</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* Low Stock */}
                      {alerts.lowStockCount > 0 && (
                        <Link
                          href="/reorder"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center justify-between rounded-xl bg-surface-muted/60 hover:bg-surface-muted p-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Package className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                            <span className="text-xs font-medium text-ink truncate">
                              {alerts.lowStockCount} {lang === "ne" ? "सामान कम स्टक वा सकियो" : "low stock items"}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-brand shrink-0">
                            {lang === "ne" ? "हेर्नुहोस् →" : "View →"}
                          </span>
                        </Link>
                      )}

                      {/* Near Expiry */}
                      {alerts.expiringCount > 0 && (
                        <Link
                          href="/inventory?filter=expiring"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center justify-between rounded-xl bg-surface-muted/60 hover:bg-surface-muted p-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Clock className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                            <span className="text-xs font-medium text-ink truncate">
                              {alerts.expiringCount} {lang === "ne" ? "सामान १५ दिनमा म्याद सकिँदै" : "expiring within 15 days"}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-brand shrink-0">
                            {lang === "ne" ? "हेर्नुहोस् →" : "View →"}
                          </span>
                        </Link>
                      )}

                      {/* Khata credit limit exceeded */}
                      {alerts.khataExceededCount > 0 && (
                        <Link
                          href="/khata"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center justify-between rounded-xl bg-surface-muted/60 hover:bg-surface-muted p-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <BookUser className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                            <span className="text-xs font-medium text-ink truncate">
                              {alerts.khataExceededCount} {lang === "ne" ? "ग्राहकको सीमा नाघ्यो" : "customers over limit"}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-brand shrink-0">
                            {lang === "ne" ? "हेर्नुहोस् →" : "View →"}
                          </span>
                        </Link>
                      )}

                      {/* Overdue payables */}
                      {alerts.overduePayablesCount > 0 && (
                        <Link
                          href="/bills"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center justify-between rounded-xl bg-surface-muted/60 hover:bg-surface-muted p-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Truck className="h-3.5 w-3.5 shrink-0 text-brand" />
                            <span className="text-xs font-medium text-ink truncate">
                              {alerts.overduePayablesCount} {lang === "ne" ? "सप्लायर बाँकी रकम" : "overdue supplier bills"}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-brand shrink-0">
                            {lang === "ne" ? "हेर्नुहोस् →" : "View →"}
                          </span>
                        </Link>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 rounded-xl bg-status-success-bg/60 p-2 text-xs text-status-success-text">
                      <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span className="text-xs font-medium">
                        {lang === "ne" ? "कुनै सक्रिय चेतावनी छैन, सबै सामान्य छ" : "All systems healthy, no active warnings"}
                      </span>
                    </div>
                  )}
                </div>

                {/* 4. Action Tools */}
                <div className="pt-2.5 space-y-1">
                  {/* Shift */}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      setShiftDialogOpen(true);
                    }}
                    className="w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted/80 transition-colors group cursor-pointer outline-none"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand/10 text-brand group-hover:bg-brand/20 transition-colors">
                        <Clock className="h-3.5 w-3.5" />
                      </div>
                      <div className="text-left">
                        <p className="font-semibold text-ink leading-tight">
                          {lang === "ne" ? "सिफ्ट व्यवस्थापन" : "Cashier Shift"}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {lang === "ne" ? "सिफ्ट खोल्ने / बन्द गर्ने" : "Open, count, and close shift"}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-ink-muted group-hover:text-ink transition-transform group-hover:translate-x-0.5" />
                  </button>

                  {/* Shortcuts */}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      openShortcutHelp();
                    }}
                    className="w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted/80 transition-colors group cursor-pointer outline-none"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted group-hover:bg-surface transition-colors">
                        <CircleHelp className="h-3.5 w-3.5" />
                      </div>
                      <div className="text-left">
                        <p className="font-semibold text-ink leading-tight">
                          {lang === "ne" ? "किबोर्ड सर्टकटहरू" : "Keyboard Shortcuts"}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {lang === "ne" ? "छिटो चलाउन किबोर्ड" : "Keys 1-9, F1, F2, ⌘K, Esc"}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-md bg-surface-muted px-1.5 py-0.2 text-xs font-mono text-ink-muted">
                      ?
                    </span>
                  </button>

                  {/* Backup & Phone QR */}
                  <Link
                    href="/reports#backup"
                    onClick={() => setProfileOpen(false)}
                    className="w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted/80 transition-colors group cursor-pointer outline-none"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 group-hover:bg-emerald-500/20 transition-colors">
                        <Wifi className="h-3.5 w-3.5" />
                      </div>
                      <div className="text-left">
                        <p className="font-semibold text-ink leading-tight">
                          {lang === "ne" ? "ब्याकअप तथा फोन QR" : "Backup & Phone QR"}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {lang === "ne" ? "फोन स्क्यानर र डाटाबेस सुरक्षित" : "Sync phone scanner & save SQLite DB"}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-ink-muted group-hover:text-ink transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </header>

      {/* ── MAIN CONTENT CANVAS ── */}
      <main
        className={cn(
          "mx-auto w-full max-w-[1520px] flex-1 min-h-0",
          isCounter
            ? "px-2.5 py-1 sm:px-5 sm:py-2 md:overflow-hidden pb-20 md:pb-2 flex flex-col"
            : "px-3 py-3 sm:px-6 sm:py-5 pb-24 lg:pb-6"
        )}
      >
        <div
          className={cn(
            "surface-card",
            isCounter
              ? "p-2.5 sm:p-3.5 md:h-full md:flex md:flex-col md:min-h-0 md:overflow-hidden shadow-xs"
              : "min-h-[calc(100vh-120px)] p-4 sm:p-7"
          )}
        >
          {children}
        </div>
      </main>

      {/* ── MOBILE BOTTOM NAVIGATION BAR (Phones & Compact Viewports) ── */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-surface/95 px-2.5 py-1.5 backdrop-blur-lg">
        <div className="flex items-center justify-around gap-1 max-w-md mx-auto">
          {/* 1. Counter */}
          <Link
            href="/"
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-2 text-xs font-semibold transition-all",
              pathname === "/"
                ? "bg-brand text-brand-foreground"
                : "text-ink-muted hover:text-ink active:bg-surface-muted"
            )}
          >
            <ShoppingCart className={cn("h-4 w-4", pathname === "/" ? "text-accent" : "text-ink-muted")} />
            <span className="whitespace-nowrap">
              {lang === "ne" ? "बिक्री" : "Counter"}
            </span>
          </Link>

          {/* 2. DEDICATED PHONE SCANNER */}
          <Link
            href="/scan"
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-2 text-xs font-bold transition-all relative",
              pathname === "/scan"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-emerald-500 hover:text-emerald-400 active:bg-surface-muted"
            )}
          >
            <Barcode className={cn("h-4 w-4", pathname === "/scan" ? "text-white" : "text-emerald-500")} />
            <span className="whitespace-nowrap">
              {lang === "ne" ? "स्क्यान" : "Scan"}
            </span>
          </Link>

          {/* 3. Khata */}
          <Link
            href="/khata"
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-2 text-xs font-semibold transition-all",
              pathname.startsWith("/khata")
                ? "bg-brand text-brand-foreground"
                : "text-ink-muted hover:text-ink active:bg-surface-muted"
            )}
          >
            <BookUser className={cn("h-4 w-4", pathname.startsWith("/khata") ? "text-accent" : "text-ink-muted")} />
            <span className="whitespace-nowrap">
              {lang === "ne" ? "उधारो" : "Khata"}
            </span>
          </Link>

          {/* 4. Stock */}
          <Link
            href="/inventory"
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-2 text-xs font-semibold transition-all",
              pathname.startsWith("/inventory")
                ? "bg-brand text-brand-foreground"
                : "text-ink-muted hover:text-ink active:bg-surface-muted"
            )}
          >
            <Package className={cn("h-4 w-4", pathname.startsWith("/inventory") ? "text-accent" : "text-ink-muted")} />
            <span className="whitespace-nowrap">
              {lang === "ne" ? "स्टक" : "Stock"}
            </span>
          </Link>

          {/* 5. "More" Sheet trigger for remaining items */}
          <DropdownMenu open={moreMenuOpen} onOpenChange={setMoreMenuOpen}>
            <DropdownMenuTrigger className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-2 text-xs font-semibold transition-all outline-none",
              pathname === "/suppliers" || pathname === "/delivery" || pathname === "/reports" || pathname === "/bills" || pathname === "/count" || pathname === "/reorder"
                ? "bg-brand text-brand-foreground"
                : "text-ink-muted hover:text-ink active:bg-surface-muted"
            )}>
              <Compass className="h-4 w-4" />
              <span>{lang === "ne" ? "थप" : "More"}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top" className="w-56 mb-2 rounded-2xl border-border bg-surface p-2 shadow-xl">
              <DropdownMenuItem
                render={<Link href="/suppliers" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <Warehouse className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "सप्लायर्स (खरिद)" : "Suppliers"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/delivery" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <Truck className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "डेलिभरी" : "Deliveries"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/reports" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <BarChart3 className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "रिपोर्ट तथा हिसाब" : "Reports & Accounts"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/bills" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <Warehouse className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "खरिद बिल तथा भ्याट" : "Vendor Bills & VAT"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/reorder" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <Package className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "अर्डर पाना" : "Reorder Sheet"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/count" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <BookUser className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "स्टक गणना" : "Stock Count"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Cashier Shift Modal */}
      <ShiftDialog
        isOpen={shiftDialogOpen}
        onClose={() => setShiftDialogOpen(false)}
        onShiftChanged={() => router.refresh()}
      />
    </div>
  );
}
export default AppShell;
