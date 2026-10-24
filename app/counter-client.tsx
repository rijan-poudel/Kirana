"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Boxes,
  Camera,
  Eye,
  EyeOff,
  Layers,
  Pause,
  Receipt,
  RotateCcw,
  ShoppingBag,
  ShoppingCart,
  Store,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { CustomerOption, PriceMode, ProductCardData } from "@/lib/types";
import { formatNPR } from "@/lib/format";
import { previewSalesBillNumber } from "@/actions/shop-actions";
import { useLanguage } from "@/components/language";
import { useCart } from "@/hooks/use-cart";
import { useHeldBills } from "@/hooks/use-held-bills";
import { useScanner } from "@/hooks/use-scanner";
import { useTabLock } from "@/hooks/use-tab-lock";
import { ProductShelf } from "@/components/counter/product-shelf";
import { CartPanel } from "@/components/counter/cart-panel";
import { PaymentPanel } from "@/components/counter/payment-panel";
import { HeldBillsBar } from "@/components/counter/held-bills";
import { ScannerSheet } from "@/components/counter/scanner-sheet";
import { CounterReturnDialog } from "@/components/counter/return-dialog";
import ProductQuickAddDialog from "./product-quick-add";
import CustomerPicker from "./customer-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export default function CounterClient({
  products: initialProducts,
  customers,
  quickIds,
  todayStats,
  paymentQrDataUrl,
  receiptWidthMm,
  receiptLogoUrl,
}: {
  products: ProductCardData[];
  customers: CustomerOption[];
  quickIds: string[];
  todayStats: { bills: number; salesValue: number; cashCollected: number };
  paymentQrDataUrl?: string | null;
  receiptWidthMm?: number;
  receiptLogoUrl?: string | null;
}) {
  const router = useRouter();
  const { lang, t } = useLanguage();

  // Mode: retail vs wholesale
  const [mode, setMode] = useState<PriceMode>("retail");
  const [panMode, setPanMode] = useState(false);
  const [previewBillNo, setPreviewBillNo] = useState<string | null>(null);

  // Quick-add mid-scan product state
  const [quickAddBarcode, setQuickAddBarcode] = useState<string | null>(null);
  const [localProducts, setLocalProducts] = useState<ProductCardData[]>([]);

  // Combined product catalog (props + local mid-scan additions)
  const products = useMemo(
    () => [...localProducts, ...initialProducts],
    [localProducts, initialProducts]
  );

  // Phone tab view: "shelf" vs "bill" (< 768px only)
  const [mobileTab, setMobileTab] = useState<"shelf" | "bill">("shelf");

  // Inline checkout panel state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerPickerModalOpen, setCustomerPickerModalOpen] = useState(false);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);

  // Counter quick discount & privacy toggle
  const [cartDiscount, setCartDiscount] = useState<{
    type: "none" | "flat" | "percent";
    value: number;
    note?: string;
  }>({ type: "none", value: 0 });
  const [showTodayAmounts, setShowTodayAmounts] = useState(true);

  // Multi-tab lock protection
  const { hasMultipleTabs } = useTabLock();
  const [tabAlertDismissed, setTabAlertDismissed] = useState(false);
  const prevHasMultiple = useRef(hasMultipleTabs);

  useEffect(() => {
    if (hasMultipleTabs && !prevHasMultiple.current) {
      setTabAlertDismissed(false);
    }
    prevHasMultiple.current = hasMultipleTabs;
  }, [hasMultipleTabs]);

  // Cart hook
  const {
    cart,
    setCart,
    cartHydrated,
    pinnedCustomerId,
    setPinnedCustomerId,
    lastAddedKey,
    addToCart,
    removeFromCart,
    updateQuantity,
    updateRate,
    changeUnit,
    clearCart,
    subtotal,
  } = useCart(products, mode);

  // Held bills hook
  const { heldBills, holdCurrentBill, restoreHeldBill, removeHeldBill } =
    useHeldBills(products);

  // Barcode scanner hook
  const {
    soundEnabled,
    toggleSound,
    scanFlash,
    scanDialogOpen,
    setScanDialogOpen,
    scanCameraActive,
    setScanCameraActive,
    playScanBeep,
    playModeSwitchSound,
  } = useScanner({
    products,
    onScanMatch: (product) => {
      addToCart(product);
      toast.success(
        lang === "ne"
          ? `${product.name} बिलमा थपियो`
          : `Added ${product.name} to bill`
      );
    },
    onScanUnknown: (barcode) => {
      setQuickAddBarcode(barcode);
    },
  });

  // Switch pricing mode with sound feedback
  function handleModeChange(newMode: PriceMode) {
    if (newMode === mode) return;
    playModeSwitchSound(newMode);
    setMode(newMode);
  }

  // Hold current bill (cart, pricing mode, customer pin AND discount travel together)
  function handleHoldBill() {
    if (cart.length === 0) return;
    const held = holdCurrentBill(cart, mode, pinnedCustomerId, cartDiscount);
    if (held) {
      clearCart();
      setCartDiscount({ type: "none", value: 0 });
      toast.info(
        lang === "ne"
          ? `बिल थाँती राखियो (${held.label})`
          : `Parked bill (${held.label})`
      );
    }
  }

  // Restore held bill
  function handleRestoreHeldBill(held: any) {
    // If current cart has items, park it first
    if (cart.length > 0) {
      holdCurrentBill(cart, mode, pinnedCustomerId, cartDiscount);
    }
    const restored = restoreHeldBill(held.id);
    if (restored) {
      setCart(restored.cart);
      setMode(restored.mode);
      // Restore the bill's exact context — including no-customer walk-ins,
      // so a stale pin can't attach udharo to the wrong customer.
      setPinnedCustomerId(restored.customerId ?? null);
      setCartDiscount(restored.discount ?? { type: "none", value: 0 });
      toast.success(
        lang === "ne"
          ? `बिल पुन: लोड गरियो (${restored.label})`
          : `Restored bill (${restored.label})`
      );
    }
  }

  // Pre-fetch next bill number preview
  useEffect(() => {
    previewSalesBillNumber()
      .then((res) => {
        if (res.ok) setPreviewBillNo(res.data);
      })
      .catch(() => {});
  }, [panMode, cart.length]);

  // Global POS Hotkeys (F2: Checkout, F4: Mode, F8: Hold, /: Search)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "F2") {
        e.preventDefault();
        if (cart.length > 0) setCheckoutOpen(true);
      } else if (e.key === "F4") {
        e.preventDefault();
        handleModeChange(mode === "retail" ? "wholesale" : "retail");
      } else if (e.key === "F8") {
        e.preventDefault();
        handleHoldBill();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cart, mode, pinnedCustomerId, cartDiscount]);

  return (
    <div className="flex flex-col md:h-full md:min-h-0 md:overflow-hidden gap-2">
      {/* Multi-tab Collision Alert */}
      {hasMultipleTabs && !tabAlertDismissed && (
        <div className="shrink-0 flex items-center justify-between gap-2 rounded-2xl border border-status-warning-border bg-status-warning-bg/60 px-3 py-1.5 text-xs font-semibold text-status-warning-text animate-in fade-in">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 shrink-0 text-status-warning-text" />
            <span>
              {lang === "ne"
                ? "सचेत: अर्को ट्याबमा पनि काउन्टर खुला छ। एउटै ब्राउजरमा दुई बिलिङ गर्दा नम्बर जुध्न सक्छ।"
                : "Notice: Another Counter tab is open in this browser. Keep one open for fastest billing."}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setTabAlertDismissed(true)}
            className="rounded-full p-1 hover:bg-status-warning-bg text-status-warning-text cursor-pointer transition-colors"
            title="Dismiss notice"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Held Bills Chip Bar */}
      <div className="shrink-0">
        <HeldBillsBar
          heldBills={heldBills}
          onRestore={handleRestoreHeldBill}
          onRemove={removeHeldBill}
        />
      </div>

      {/* ── LIVE COUNTER / TODAY'S CASHIER STRIP ── */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border border-border/80 bg-surface px-3 py-1.5 text-xs shadow-2xs">
        {/* Left: Shift & Today's Sales Status */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:gap-x-4">
          <div className="flex items-center gap-1.5 font-bold text-ink">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="whitespace-nowrap font-heading text-xs font-bold text-ink">
              {lang === "ne" ? "लाइभ काउन्टर" : "Live Counter"}
            </span>
            <button
              type="button"
              onClick={() => setShowTodayAmounts((prev) => !prev)}
              className="p-0.5 rounded-full text-ink-muted hover:text-ink cursor-pointer transition-colors"
              title={showTodayAmounts ? "Hide amounts (Privacy)" : "Show amounts"}
              aria-label="Toggle amounts visibility"
            >
              {showTodayAmounts ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 sm:gap-x-3 text-[11px] text-ink-muted">
            <div className="flex items-center gap-1 whitespace-nowrap">
              <span>{lang === "ne" ? "आजको बिल:" : "Today:"}</span>
              <span className="font-mono font-bold text-ink">
                {todayStats.bills}
              </span>
            </div>

            <div className="flex items-center gap-1 whitespace-nowrap">
              <span>{lang === "ne" ? "बिक्री:" : "Sales:"}</span>
              <span className="whitespace-nowrap font-mono font-bold text-brand">
                {showTodayAmounts ? formatNPR(todayStats.salesValue) : "••••"}
              </span>
            </div>

            <div className="flex items-center gap-1 whitespace-nowrap">
              <span>{lang === "ne" ? "दराज नगद:" : "Drawer Cash:"}</span>
              <span className="whitespace-nowrap font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {showTodayAmounts ? formatNPR(todayStats.cashCollected) : "••••"}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Active Mode Pill */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleModeChange(mode === "retail" ? "wholesale" : "retail")}
            className={cn(
              "flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold transition-all cursor-pointer border",
              mode === "wholesale"
                ? "bg-purple-100 text-purple-700 border-purple-300 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-800"
                : "bg-surface-muted text-ink border-border hover:border-brand/40"
            )}
            title="Toggle Retail / Wholesale (F4)"
          >
            <span>{mode === "wholesale" ? (lang === "ne" ? "थोक मोड" : "Wholesale Mode") : (lang === "ne" ? "खुद्रा मोड" : "Retail Mode")}</span>
            <span className="pointer-coarse:hidden rounded bg-black/10 dark:bg-white/10 px-1 font-mono text-[9px]">F4</span>
          </button>
        </div>
      </div>

      {/* Phone View Mode Toggle (< 768px only) */}
      <div className="shrink-0 flex md:hidden items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-1">
        <button
          type="button"
          onClick={() => setMobileTab("shelf")}
          className={cn(
            "flex-1 rounded-xl py-2 text-xs font-bold transition-all cursor-pointer",
            mobileTab === "shelf"
              ? "bg-brand text-brand-foreground shadow-2xs"
              : "text-ink-muted hover:text-ink"
          )}
        >
          {lang === "ne" ? "सामान सूची (Shelf)" : "Products Shelf"}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("bill")}
          className={cn(
            "flex-1 rounded-xl py-2 text-xs font-bold transition-all cursor-pointer relative",
            mobileTab === "bill"
              ? "bg-brand text-brand-foreground shadow-2xs"
              : "text-ink-muted hover:text-ink"
          )}
        >
          <span>{lang === "ne" ? "चालु बिल" : "Current Bill"}</span>
          {cart.length > 0 && (
            <span className="ml-1.5 rounded-full bg-accent px-1.5 py-0.2 text-[10px] font-bold text-accent-foreground">
              {cart.length}
            </span>
          )}
        </button>
      </div>

      {/* ── TABLET-FIRST TWO-PANE LAYOUT (768px+) ── */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 md:flex-1 md:min-h-0 md:h-full md:overflow-hidden items-stretch">
        {/* LEFT PANE: Product Shelf (Visible on tablet/desktop, toggled on phone) */}
        <div
          className={cn(
            "md:col-span-7 xl:col-span-7 flex flex-col md:h-full md:min-h-0 md:overflow-hidden",
            mobileTab !== "shelf" && "hidden md:flex"
          )}
        >
          <ProductShelf
            products={products}
            quickIds={quickIds}
            mode={mode}
            onModeChange={handleModeChange}
            panMode={panMode}
            onPanModeChange={setPanMode}
            soundEnabled={soundEnabled}
            onToggleSound={toggleSound}
            onAddToCart={(product) => {
              addToCart(product);
              playScanBeep();
            }}
            onOpenScanner={() => {
              setScanDialogOpen(true);
              setScanCameraActive(true);
            }}
            onOpenReturn={() => setReturnDialogOpen(true)}
            scanFlash={scanFlash}
          />
        </div>

        {/* RIGHT PANE: Live Bill OR In-place Payment Panel */}
        <div
          className={cn(
            "relative md:col-span-5 xl:col-span-5 md:h-full md:min-h-0 md:overflow-hidden flex flex-col",
            mobileTab !== "bill" && "hidden md:flex"
          )}
        >
          {/* Live Bill Register */}
          <div className={cn("h-full md:min-h-0 md:overflow-hidden", checkoutOpen && "hidden")}>
            <CartPanel
              cart={cart}
              products={products}
              customers={customers}
              pinnedCustomerId={pinnedCustomerId}
              mode={mode}
              onClearPinnedCustomer={() => setPinnedCustomerId(null)}
              onOpenCustomerPicker={() => setCustomerPickerModalOpen(true)}
              onUpdateQuantity={updateQuantity}
              onUpdateRate={updateRate}
              onChangeUnit={changeUnit}
              onRemoveLine={removeFromCart}
              onClearCart={() => {
                clearCart();
                setCartDiscount({ type: "none", value: 0 });
              }}
              onRestoreCart={(restored) => setCart(restored)}
              discount={cartDiscount}
              onUpdateDiscount={setCartDiscount}
              onHoldBill={handleHoldBill}
              onOpenCheckout={() => setCheckoutOpen(true)}
              lastAddedKey={lastAddedKey}
              previewBillNo={previewBillNo}
            />
          </div>

          {/* In-place Payment Panel (Smoothly takes over the right column) */}
          {checkoutOpen && (
            <PaymentPanel
              cart={cart}
              products={products}
              customers={customers}
              pinnedCustomerId={pinnedCustomerId}
              mode={mode}
              panMode={panMode}
              isOpen={checkoutOpen}
              onClose={() => setCheckoutOpen(false)}
              onSaleComplete={() => {
                clearCart();
                setCartDiscount({ type: "none", value: 0 });
                setCheckoutOpen(false);
                router.refresh();
              }}
              initialDiscount={cartDiscount}
              paymentQrDataUrl={paymentQrDataUrl}
              receiptWidthMm={receiptWidthMm}
              receiptLogoUrl={receiptLogoUrl}
            />
          )}
        </div>
      </div>

      {/* Floating Checkout Bar for Mobile when Shelf tab is visible */}
      {mobileTab === "shelf" && cart.length > 0 && !checkoutOpen && (
        <div className="md:hidden fixed bottom-16 inset-x-3 z-20">
          <Button
            size="lg"
            onClick={() => {
              setMobileTab("bill");
              setCheckoutOpen(true);
            }}
            className="w-full justify-between shadow-lg"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold">
                {cart.length}
              </span>
              <span>{lang === "ne" ? "बिल हेर्नुहोस् र भुक्तानी" : "View Bill & Checkout"}</span>
            </div>
            <span className="font-mono text-sm font-bold">
              Rs. {subtotal}
            </span>
          </Button>
        </div>
      )}

      {/* Camera Barcode Scanner Sheet */}
      <ScannerSheet
        open={scanDialogOpen}
        onOpenChange={setScanDialogOpen}
        active={scanCameraActive}
        onActiveChange={setScanCameraActive}
        onDetected={(code) => {
          const match = products.find((p) => p.barcode && p.barcode.trim() === code.trim());
          if (match) {
            addToCart(match);
            playScanBeep();
          } else {
            setQuickAddBarcode(code);
          }
        }}
        labelForCode={(code) => {
          const match = products.find((p) => p.barcode && p.barcode.trim() === code.trim());
          return match?.name ?? null;
        }}
      />

      {/* Quick Add Product Dialog (for unknown scanned barcodes) */}
      <ProductQuickAddDialog
        open={Boolean(quickAddBarcode)}
        barcode={quickAddBarcode ?? ""}
        existingCategories={Array.from(new Set(products.map((p) => p.category).filter(Boolean)))}
        onCreated={(newProduct) => {
          setLocalProducts((prev) => [newProduct, ...prev]);
          addToCart(newProduct);
          setQuickAddBarcode(null);
          toast.success(
            lang === "ne"
              ? `${newProduct.name} क्याटलग र बिलमा थपियो`
              : `Added ${newProduct.name} to catalog and bill`
          );
        }}
        onCancel={() => setQuickAddBarcode(null)}
        resumeScan={false}
      />

      {/* Customer Picker Dialog for Pinning Regulars */}
      <Dialog open={customerPickerModalOpen} onOpenChange={setCustomerPickerModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {lang === "ne" ? "नियमित ग्राहक छान्नुहोस्" : "Pin Regular Customer"}
            </DialogTitle>
          </DialogHeader>
          <div className="my-2">
            <CustomerPicker
              customers={customers}
              selectedId={pinnedCustomerId}
              onSelect={(id) => {
                setPinnedCustomerId(id);
                setCustomerPickerModalOpen(false);
              }}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Quick Return & Exchange Dialog */}
      <CounterReturnDialog
        isOpen={returnDialogOpen}
        onClose={() => setReturnDialogOpen(false)}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}
