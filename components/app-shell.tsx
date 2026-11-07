"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { KiranaDesktopAPI } from "@/electron/preload";
import { useDesktopUpdate, desktopUpdateMessage } from "@/hooks/use-desktop-update";
import { Button } from "@/components/ui/button";
import { pillControl } from "@/lib/pill-styles";
import { InventorySubNav, SuppliersSubNav } from "@/components/sub-nav";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  BarChart3,
  Barcode,
  Bell,
  BookUser,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  ReceiptText,
  Clock,
  Compass,
  Download,
  Languages,
  Laptop,
  Moon,
  Package,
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
import { getStoreCleanDate, getStoreCurrentDateHeader } from "@/lib/nepali-date";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { ShiftDialog } from "@/components/shifts/shift-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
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
    return pathname === "/inventory" || pathname.startsWith("/inventory/") || pathname === "/count" || pathname === "/reorder" || pathname.startsWith("/reorder/");
  }
  if (item.href === "/suppliers") {
    return pathname === "/suppliers" || pathname === "/bills";
  }
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

const workflows = [
  {
    label: "Stock & purchasing", labelNe: "स्टक र खरिद",
    links: [
      { href: "/count", label: "Count stock", labelNe: "स्टक गन्नुहोस्", icon: ClipboardList },
      { href: "/reorder", label: "Plan a reorder", labelNe: "पुनः अर्डर", icon: Package },
      { href: "/suppliers", label: "Manage suppliers", labelNe: "सप्लायर", icon: Warehouse },
      { href: "/bills", label: "Record purchase bills", labelNe: "खरिद बिल", icon: ReceiptText },
    ],
  },
  {
    label: "Deliver & review", labelNe: "डेलिभरी र हिसाब",
    links: [
      { href: "/delivery", label: "Dispatch & track deliveries", labelNe: "डेलिभरी पठाउनुहोस् र हेर्नुहोस्", icon: Truck },
      { href: "/reports", label: "Review sales", labelNe: "बिक्री समीक्षा", icon: BarChart3 },
      { href: "/closing", label: "Close the day", labelNe: "दिनको हिसाब बन्द गर्नुहोस्", icon: CalendarClock },
    ],
  },
];

function WorkflowMenu({ pathname, mobile = false }: { pathname: string; mobile?: boolean }) {
  const { t } = useLanguage();
  const active = !isNavActive(MAIN_NAV_ITEMS[2], pathname) &&
    workflows.some((group) => group.links.some((item) => item.href === pathname));

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn(
        "flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-ring",
        pillControl,
        mobile ? "min-h-10 flex-col justify-center px-2 py-1" : "h-10 hover:bg-surface",
        active ? "bg-brand text-brand-foreground" : "text-ink-muted hover:text-ink"
      )}>
        <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t("Workflows", "कामहरू")}
        {!mobile && <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={mobile ? "top" : "bottom"} className="w-64 p-2">
        {workflows.map((group, index) => (
          <DropdownMenuGroup key={group.label}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{t(group.label, group.labelNe)}</DropdownMenuLabel>
            {group.links.map(({ href, label, labelNe, icon: Icon }) => (
              <DropdownMenuItem
                key={href}
                render={<Link href={href} prefetch={false} aria-current={pathname === href ? "page" : undefined} />}
                className="gap-2 px-2 py-2.5"
              >
                <Icon aria-hidden="true" />
                {t(label, labelNe)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, setLang, t } = useLanguage();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const desktopUpdate = useDesktopUpdate(true);
  const updateReady = desktopUpdate.status?.phase === "ready";
  const updateVisible = updateReady || desktopUpdate.status?.phase === "downloading" || desktopUpdate.status?.phase === "installing" ||
    desktopUpdate.status?.phase === "connection-required";
  const [scanSoundOn, setScanSoundOnState] = useState(true);

  useEffect(() => {
    setMounted(true);
  }, []);

  const storeDate = useMemo(() => {
    if (!mounted) return { bsDate: "", adDate: "", combined: "" };
    return getStoreCurrentDateHeader(lang);
  }, [mounted, lang]);

  const cleanDate = useMemo(() => {
    if (!mounted) return "";
    return getStoreCleanDate(lang);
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
  const [windowsCaption, setWindowsCaption] = useState(false);
  useEffect(() => {
    setWindowsCaption(Boolean((window as Window & { kiranaDesktop?: KiranaDesktopAPI }).kiranaDesktop?.hasWindowsCaption));
  }, []);

  return (
    <div
      data-windows-caption={windowsCaption || undefined}
      className={cn(
        "flex flex-col bg-canvas text-ink antialiased w-full max-w-full overflow-x-clip pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]",
        isCounter
          ? "min-h-screen md:h-[100dvh] md:max-h-[100dvh] md:overflow-hidden"
          : "min-h-screen"
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-[calc(0.75rem+env(safe-area-inset-top))] focus:left-[calc(0.75rem+env(safe-area-inset-left))] focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-brand-foreground"
      >
        {t("Skip to main content", "मुख्य सामग्रीमा जानुहोस्")}
      </a>
      <header className="sticky top-0 z-30 w-full shrink-0 border-0 bg-canvas/95 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-[1520px] min-w-0 items-center justify-between px-3 py-2 sm:px-6 lg:px-8">
          {/* Left: Store Logo & Meat & Grocery Branding */}
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/"
              prefetch={true}
              className="group relative flex h-10 w-10 sm:h-10.5 sm:w-10.5 shrink-0 items-center justify-center rounded-2xl bg-brand text-accent shadow-xs transition-transform duration-100 hover:scale-[1.02] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              title={lang === "ne" ? "मिलन मासु तथा किराना" : "Milan Meat & Grocery"}
              aria-label="Milan Meat & Grocery Home"
            >
              <Store className="h-5 w-5 transition-transform duration-150 group-hover:scale-105" />
            </Link>
            <div className="hidden sm:flex flex-col min-w-0">
              <span className="font-heading text-sm font-bold tracking-tight text-ink leading-tight truncate">
                {lang === "ne" ? "मिलन मासु तथा किराना" : "Milan Meat & Grocery"}
              </span>
              <span className="text-[11px] font-medium text-ink-muted leading-tight truncate">
                {lang === "ne" ? "मासु तथा किराना स्टोर" : "Meat & Grocery Store"}
              </span>
            </div>
          </div>

          {/* Right: Items (Counter, Dashboard, etc.) + Profile Icon */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Desktop Nav Items (Clean, Instant, Tactile) */}
            <nav aria-label={t("Shop navigation", "पसलको नेभिगेसन")} className="hidden lg:flex items-center gap-1.5 xl:gap-2 min-w-0">
              {MAIN_NAV_ITEMS.slice(0, 3).map((item) => {
                const active = isNavActive(item, pathname);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={item.href === "/" || item.href === "/khata" ? true : undefined}
                    aria-current={pathname === item.href ? "page" : undefined}
                    className={cn(
                      "group relative flex items-center gap-2 transition-colors duration-100 ease-out shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring select-none cursor-pointer",
                      pillControl,
                      active
                        ? "bg-brand text-brand-foreground shadow-xs"
                        : "text-ink-muted hover:bg-surface/90 hover:text-ink active:scale-[0.96] active:bg-brand/15"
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
              <WorkflowMenu pathname={pathname} />
            </nav>

            {/* Profile Icon with Comprehensive Control Popup */}
            <Popover open={profileOpen} onOpenChange={setProfileOpen}>
              <PopoverTrigger
                className={cn(
                  "relative flex h-10.5 w-10.5 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-surface hover:bg-surface-elevated text-ink transition-all duration-150 hover:scale-[1.02] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer",
                  profileOpen && "bg-surface-elevated shadow-xs ring-2 ring-brand/30"
                )}
                title={lang === "ne" ? "प्रोफाइल तथा सेटिङ" : "Profile & Quick Settings"}
                aria-label="Profile and quick settings"
              >
                <div className="flex h-8.5 w-8.5 items-center justify-center rounded-full bg-brand text-accent font-heading font-bold text-xs sm:text-sm shadow-2xs">
                  M
                </div>
                {updateReady && <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-accent ring-2 ring-canvas">
                  <span className="sr-only">Update ready</span>
                </span>}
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
                <div className="flex items-center gap-3 pb-3 border-b border-border/60">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand text-accent font-heading font-bold text-base shadow-xs">
                    M
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-heading text-sm font-bold tracking-tight text-ink truncate">
                      {lang === "ne" ? "मिलन मासु तथा किराना" : "Milan Meat & Grocery"}
                    </h4>
                    <p className="text-xs font-medium text-ink-muted truncate">
                      {lang === "ne" ? "मासु तथा किराना स्टोर" : "Meat & Grocery Store"}
                    </p>
                    {mounted && cleanDate && (
                      <div className="flex items-center gap-1.5 mt-0.5 text-xs text-brand font-semibold">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>{cleanDate}</span>
                      </div>
                    )}
                  </div>
                </div>

                {updateVisible && (
                  <div className="mt-3 space-y-2 rounded-xl border border-border bg-surface-muted p-3">
                    <p role="status" className="text-sm">{desktopUpdateMessage(desktopUpdate.status)}</p>
                    {updateReady && desktopUpdate.status?.version && (
                      <Button size="sm" onClick={() => void desktopUpdate.restart(desktopUpdate.status!.version!)}>
                        {t("Restart to update", "अपडेट गर्न पुनः सुरु गर्नुहोस्")}
                      </Button>
                    )}
                    {desktopUpdate.status?.phase === "connection-required" && (
                      <Link href="/settings?section=updates" className="text-sm font-semibold text-brand underline">
                        {t("Connect updates in Settings", "सेटिङमा अपडेट जोड्नुहोस्")}
                      </Link>
                    )}
                    {desktopUpdate.error && <p role="alert" className="text-sm text-danger">{desktopUpdate.error}</p>}
                  </div>
                )}

                {/* 2. Quick Action Toggles (Language, Theme, Scan Sound) */}
                <div className="grid grid-cols-3 gap-2 py-3 border-b border-border/60">

                  {/* Language */}
                  <button
                    type="button"
                    onClick={() => setLang(lang === "en" ? "ne" : "en")}
                    className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-surface-muted/70 hover:bg-surface-muted p-2.5 text-center transition-all duration-150 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                    className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-surface-muted/70 hover:bg-surface-muted p-2.5 text-center transition-all duration-150 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                      "group flex flex-col items-center justify-center gap-1.5 rounded-2xl p-2.5 text-center transition-all duration-150 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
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
                    className="w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted/80 transition-colors group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                    className="w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted/80 transition-colors group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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

                  {/* Shop settings */}
                  <Link
                    href="/settings"
                    onClick={() => setProfileOpen(false)}
                    className="w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted/80 transition-colors group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 group-hover:bg-emerald-500/20 transition-colors">
                        <Wifi className="h-3.5 w-3.5" />
                      </div>
                      <div className="text-left">
                        <p className="font-semibold text-ink leading-tight">
                          {lang === "ne" ? "पसलको सेटिङ" : "Shop settings"}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {lang === "ne" ? "ब्याकअप, बिल, मालिकको पहुँच र फोन" : "Backups, receipts, owner access & phone setup"}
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
        id="main-content"
        tabIndex={-1}
        className={cn(
          "mx-auto min-h-0 w-full max-w-[1520px] flex-1 px-3 pt-2 sm:px-6 sm:pt-3",
          isCounter
            ? "flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom))] md:overflow-hidden md:pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-2"
            : "pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-6"
        )}
      >
        <div
          className={cn(
            "surface-card pt-3 sm:pt-4",
            isCounter
              ? "px-2.5 pb-2.5 sm:px-3.5 sm:pb-3.5 md:flex md:h-full md:min-h-0 md:flex-col md:overflow-hidden shadow-xs"
              : "min-h-[calc(100vh-120px)] px-4 pb-4 sm:px-7 sm:pb-7"
          )}
        >
          {isNavActive(MAIN_NAV_ITEMS[2], pathname) && <InventorySubNav />}
          {isNavActive(MAIN_NAV_ITEMS[3], pathname) && <SuppliersSubNav />}
          {children}
        </div>
      </main>

      {/* ── MOBILE BOTTOM NAVIGATION BAR (Phones & Compact Viewports) ── */}
      <nav aria-label={t("Shop navigation", "पसलको नेभिगेसन")} className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-surface/95 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] pl-[calc(0.625rem+env(safe-area-inset-left))] pr-[calc(0.625rem+env(safe-area-inset-right))] backdrop-blur-lg">
        <div className="flex items-center justify-around gap-1 max-w-md mx-auto">
          {/* 1. Counter */}
          <Link
            href="/"
            prefetch
            aria-current={pathname === "/" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-2 text-xs font-semibold transition-colors",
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
            aria-current={pathname === "/scan" ? "page" : undefined}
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
            prefetch
            aria-current={pathname === "/khata" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-2 text-xs font-semibold transition-colors",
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
            aria-current={pathname === "/inventory" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-2 text-xs font-semibold transition-all",
              isNavActive(MAIN_NAV_ITEMS[2], pathname)
                ? "bg-brand text-brand-foreground"
                : "text-ink-muted hover:text-ink active:bg-surface-muted"
            )}
          >
            <Package className={cn("h-4 w-4", isNavActive(MAIN_NAV_ITEMS[2], pathname) ? "text-accent" : "text-ink-muted")} />
            <span className="whitespace-nowrap">
              {lang === "ne" ? "स्टक" : "Stock"}
            </span>
          </Link>

          <WorkflowMenu pathname={pathname} mobile />
        </div>
      </nav>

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
