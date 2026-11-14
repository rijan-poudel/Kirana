"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Boxes,
  Camera,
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
import { previewSalesBillNumber, recordDiscardedPricing } from "@/actions/shop-actions";
import { useLanguage } from "@/components/language";
import { canAddSellingUnit, packUse, preferredSellingUnit, sellingUnits } from "@/lib/selling-units";
import { useCart } from "@/hooks/use-cart";
import { useCartPricing } from "@/hooks/use-cart-pricing";
import { useHeldBills } from "@/hooks/use-held-bills";
import { useScanner } from "@/hooks/use-scanner";
import { useTabLock } from "@/hooks/use-tab-lock";
import { ProductShelf } from "@/components/counter/product-shelf";
import { CartPanel } from "@/components/counter/cart-panel";
import { PaymentPanel } from "@/components/counter/payment-panel";
import { HeldBillsBar } from "@/components/counter/held-bills";
import { playSuccessChime } from "@/lib/scan-sound";
import { cn } from "@/lib/utils";
import { round2 } from "@/lib/format";
import { readPendingCheckout, storePendingCheckout, type PendingCheckout } from "@/lib/pending-checkout";
import { CART_STORAGE_KEY, PINNED_CUSTOMER_STORAGE_KEY } from "@/lib/constants";

const ScannerSheet = dynamic(() => import("@/components/counter/scanner-sheet").then((module) => module.ScannerSheet));
const CounterReturnDialog = dynamic(() => import("@/components/counter/return-dialog").then((module) => module.CounterReturnDialog));
const RecentBillsDialog = dynamic(() => import("@/components/counter/recent-bills-dialog").then((module) => module.RecentBillsDialog));
const ProductQuickAddDialog = dynamic(() => import("./product-quick-add"));

export default function CounterClient({
  products: initialProducts,
  customers: serverCustomers,
  quickIds,
  paymentQrDataUrl,
  receiptWidthMm,
  receiptLogoUrl,
}: {
  products: ProductCardData[];
  customers: CustomerOption[];
  quickIds: string[];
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
  const [quickAddName, setQuickAddName] = useState<string | null>(null);
  const [localProducts, setLocalProducts] = useState<ProductCardData[]>([]);

  // Combined product catalog (props + local mid-scan additions)
  const products = useMemo(
    () => {
      const serverIds = new Set(initialProducts.map((product) => product.id));
      return [...localProducts.filter((product) => !serverIds.has(product.id)), ...initialProducts];
    },
    [localProducts, initialProducts]
  );

  const [localCustomers, setLocalCustomers] = useState<CustomerOption[]>([]);
  const customers = useMemo(() => {
    const serverIds = new Set(serverCustomers.map((customer) => customer.id));
    return [...localCustomers.filter((customer) => !serverIds.has(customer.id)), ...serverCustomers];
  }, [localCustomers, serverCustomers]);
  const [frequentIds] = useState(quickIds);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [selectedLineKey, setSelectedLineKey] = useState<string | null>(null);

  // Phone tab view: "shelf" vs "bill" (< 768px only)
  const [mobileTab, setMobileTab] = useState<"shelf" | "bill">("shelf");

  // Inline checkout panel state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [pendingCheckout, setPendingCheckout] = useState<PendingCheckout | null>(null);

  useEffect(() => {
    const attempt = readPendingCheckout();
    if (!attempt) return;
    setPendingCheckout(attempt);
    setMode(attempt.input.type === "WHOLESALE" ? "wholesale" : "retail");
    setPanMode(attempt.input.isPanBill ?? false);
    const discount = attempt.input.discount;
    if (discount) setCartDiscount({ type: discount.type, value: discount.value, note: discount.note ?? undefined });
    setMobileTab("bill");
    setCheckoutOpen(true);
  }, []);

  function updatePendingCheckout(attempt: PendingCheckout | null) {
    storePendingCheckout(attempt);
    setPendingCheckout(attempt);
  }

  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [returnBillId, setReturnBillId] = useState<string | null>(null);
  const [recentBillsOpen, setRecentBillsOpen] = useState(false);

  // Counter quick discount
  const [cartDiscount, setCartDiscount] = useState<{
    type: "none" | "flat" | "percent";
    value: number;
    note?: string;
  }>({ type: "none", value: 0 });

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
  } = useCart(products, mode);
  useEffect(() => {
    if (readPendingCheckout()) return;
    try {
      const raw = localStorage.getItem("kirana:counter-bill-options");
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.mode === "wholesale") setMode("wholesale");
      if (saved.pan === true) setPanMode(true);
      const discount = saved.discount;
      if (discount && ["none", "flat", "percent"].includes(discount.type) &&
          Number.isFinite(discount.value) && discount.value >= 0) {
        setCartDiscount({
          type: discount.type, value: discount.value,
          note: typeof discount.note === "string" ? discount.note : undefined,
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      if (cart.length) localStorage.setItem("kirana:counter-bill-options", JSON.stringify({ mode, pan: panMode, discount: cartDiscount }));
      else localStorage.removeItem("kirana:counter-bill-options");
    } catch {}
  }, [cartHydrated, cart.length, mode, panMode, cartDiscount]);

  const pricing = useCartPricing(cart, products, pinnedCustomerId, mode, panMode);
  const subtotal = pricing.subtotal;

  const hasWholesalePacks = cart.some((line) =>
    products.find((product) => product.id === line.productId)?.units.some((unit) =>
      unit.name === line.unitName && packUse(unit) === "WHOLESALE"
    )
  );

  useEffect(() => {
    if (cartHydrated && hasWholesalePacks) setMode("wholesale");
  }, [cartHydrated, hasWholesalePacks]);

  const productsById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const availableStock = useMemo(() => {
    const remaining = new Map<string, number>();
    for (const line of cart) {
      const product = productsById.get(line.productId);
      if (!product) continue;
      const factor = product.units.find((unit) => unit.name === line.unitName)?.factor ?? 1;
      const before = remaining.get(line.productId) ?? product.stockQuantity;
      remaining.set(line.productId, round2(before - round2(line.quantity * factor)));
    }
    return remaining;
  }, [cart, productsById]);

  function addProduct(product: ProductCardData, requestedUnit?: string) {
    if (product.sellAs !== "BOTH" && product.sellAs !== (mode === "wholesale" ? "WHOLESALE" : "RETAIL")) {
      toast.error(t("This product is unavailable in the current selling mode.", "यो सामान हालको बिक्री मोडमा उपलब्ध छैन।"));
      return false;
    }
    const requested = requestedUnit ?? preferredSellingUnit(product, mode);
    const unit = sellingUnits(product, mode).find((entry) => entry.name === requested);
    if (!unit) {
      toast.error(t("This pack is unavailable in the current selling mode.", "यो प्याक हालको बिक्री मोडमा उपलब्ध छैन।"));
      return false;
    }
    if (!canAddSellingUnit(availableStock.get(product.id) ?? product.stockQuantity, unit)) {
      toast.error(t(`There is not enough stock left for one ${unit.name}.`, `एक ${unit.name} का लागि पर्याप्त स्टक बाँकी छैन।`));
      return false;
    }
    addToCart(product, unit.name);
    setSelectedLineKey(null);
    return true;
  }

  const billRevision = useRef(0);
  function openCheckout() {
    if (cart.length === 0) return;
    if (!pricing.ready) {
      toast.error(pricing.error ?? "Checking prices. Try again in a moment.");
      return;
    }
    const shortage = cart.find((line) => (availableStock.get(line.productId) ?? 0) < 0);
    if (shortage) {
      const name = productsById.get(shortage.productId)?.name ?? "this product";
      toast.error(t(`Reduce the quantity for ${name} before taking payment.`, `भुक्तानी लिनुअघि ${name} को मात्रा घटाउनुहोस्।`));
      return;
    }
    billRevision.current += 1;
    setMobileTab("bill");
    setCheckoutOpen(true);
  }

  function removeBillLine(productId: string, unitName: string) {
    const removed = cart.find((line) => line.productId === productId && line.unitName === unitName);
    if (!removed) return;
    const revision = billRevision.current;
    removeFromCart(productId, unitName);
    toast.info(t("Item removed from bill", "बिलबाट सामान हटाइयो"), {
      duration: 5000,
      action: {
        label: t("Undo", "फिर्ता ल्याउनुहोस्"),
        onClick: () => {
          if (billRevision.current !== revision) return;
          if (window.matchMedia("(min-width: 768px) and (pointer: fine)").matches) {
            document.getElementById("pos-search-input")?.focus({ preventScroll: true });
          }
          setCart((previous) => {
            const match = previous.find((line) => line.productId === productId && line.unitName === unitName);
            return match
              ? previous.map((line) => line === match ? { ...line, quantity: round2(line.quantity + removed.quantity) } : line)
              : [...previous, removed];
          });
        },
      },
    });
  }

  // Held bills hook
  const { heldBills, holdCurrentBill, restoreHeldBill, removeHeldBill } =
    useHeldBills(products);

  // Barcode scanner hook (sound toggle itself lives in the profile popup now)
  const {
    scanFlash,
    scanDialogOpen,
    setScanDialogOpen,
    scanCameraActive,
    setScanCameraActive,
    playScanBeep,
    playModeSwitchSound,
  } = useScanner({
    products,
    enabled: !checkoutOpen,
    onScanMatch: (product) => {
      if (!addProduct(product)) return;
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

  const receivePhoneScan = useRef<(barcode: string) => void>(() => {});
  useEffect(() => {
    receivePhoneScan.current = (barcode) => {
      const match = products.find((product) => product.barcode?.trim() === barcode);
      playScanBeep();
      if (match) {
        if (!addProduct(match)) return;
        toast.success(lang === "ne" ? `फोनबाट थपियो: ${match.name}` : `Added from phone: ${match.name}`);
      } else {
        setQuickAddBarcode(barcode);
      }
    };
  }, [products, addToCart, playScanBeep, lang]);

  const phoneScanCursor = useRef<number | null>(null);
  useEffect(() => {
    if (checkoutOpen) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let polling = false;
    const isVisible = () => document.visibilityState !== "hidden";

    async function poll() {
      if (polling || controller.signal.aborted || !isVisible()) return;
      polling = true;
      try {
        const cursor = phoneScanCursor.current;
        const query = cursor === null ? "?start=1" : `?since=${cursor}`;
        const res = await fetch(`/api/remote-scan${query}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (controller.signal.aborted || !isVisible() || !data.ok || !Array.isArray(data.scans)) return;

        phoneScanCursor.current = data.serverTime;
        for (const scan of data.scans) {
          const barcode = String(scan.barcode).trim();
          if (barcode) receivePhoneScan.current(barcode);
        }
      } catch {
        // A disconnected phone or server can recover on the next poll.
      } finally {
        polling = false;
        if (!controller.signal.aborted && isVisible()) timer = setTimeout(poll, 1000);
      }
    }

    function onVisibilityChange() {
      clearTimeout(timer);
      if (isVisible()) void poll();
    }
    void poll();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [checkoutOpen]);

  // Switch pricing mode with sound feedback
  function handleModeChange(newMode: PriceMode) {
    if (newMode === mode) return;
    const hasIncompatiblePack = cart.some((line) => {
      const product = products.find((entry) => entry.id === line.productId);
      return product && !sellingUnits(product, newMode).some((unit) => unit.name === line.unitName);
    });
    if (hasIncompatiblePack) {
      toast.error(t("Hold the bill or remove packs unavailable in the other selling mode.", "बिल थाँती राख्नुहोस् वा अर्को बिक्री मोडमा उपलब्ध नभएका प्याक हटाउनुहोस्।"));
      return;
    }
    playModeSwitchSound(newMode);
    setMode(newMode);
  }

  // Hold current bill (cart, pricing mode, customer pin AND discount travel together)
  function handleHoldBill() {
    if (cart.length === 0) return;
    const held = holdCurrentBill(pricing.lines, mode, pinnedCustomerId, cartDiscount);
    if (held) {
      billRevision.current += 1;
      clearCart();
      setPinnedCustomerId(null);
      setCartDiscount({ type: "none", value: 0 });
      toast.info(
        lang === "ne"
          ? "बिल थाँती राखियो"
          : "Bill put on hold",
        {
          id: "held-bill-status",
          description: lang === "ne" ? `${held.label} · थाँती बिलबाट फेरि खोल्नुहोस्।` : `${held.label} · Open it again from Held bills.`,
        }
      );
    }
  }

  // Restore held bill
  function handleRestoreHeldBill(held: any) {
    // If current cart has items, park it first
    if (cart.length > 0) {
      holdCurrentBill(pricing.lines, mode, pinnedCustomerId, cartDiscount);
    }
    const restored = restoreHeldBill(held.id);
    if (restored) {
      billRevision.current += 1;
      setCart(restored.cart);
      setMode(restored.mode);
      // Restore the bill's exact context — including no-customer walk-ins,
      // so a stale pin can't attach udharo to the wrong customer.
      setPinnedCustomerId(restored.customerId ?? null);
      setCartDiscount(restored.discount ?? { type: "none", value: 0 });
      toast.success(
        lang === "ne"
          ? `बिल पुन: लोड गरियो (${restored.label})`
          : `Restored bill (${restored.label})`,
        { id: "held-bill-status" }
      );
    }
  }

  // Refresh the preview when a bill starts or clears, without querying for each line.
  const hasCart = cart.length > 0;
  useEffect(() => {
    let active = true;
    previewSalesBillNumber()
      .then((res) => {
        if (active && res.ok) setPreviewBillNo(res.data);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [hasCart]);

  const counterDialogOpen = returnDialogOpen || recentBillsOpen ||
    scanDialogOpen || quickAddBarcode !== null || quickAddName !== null;
  const activeLine = cart.find((line) => `${line.productId}:${line.unitName}` === selectedLineKey)
    ?? cart.find((line) => `${line.productId}:${line.unitName}` === lastAddedKey)
    ?? cart[0];
  const activeLineKey = activeLine ? `${activeLine.productId}:${activeLine.unitName}` : null;

  useEffect(() => {
    if (checkoutOpen || counterDialogOpen || !window.matchMedia("(min-width: 768px) and (pointer: fine)").matches) return;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active === document.body || active?.id === "main-content" || active?.matches('a[href="/"]')) {
        document.getElementById("pos-search-input")?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [checkoutOpen, counterDialogOpen]);

  // Keep shortcuts synchronized with the rendered payment readiness before
  // the browser can accept another key after a price response.
  useLayoutEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (checkoutOpen || counterDialogOpen || event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("[role='dialog'], [role='menu']")) return;
      const editing = target?.closest("input, textarea, select, [contenteditable=true]");
      const emptySearch = target instanceof HTMLInputElement && target.id === "pos-search-input" && target.value === "";

      if (event.altKey && event.key.toLowerCase() === "r") {
        event.preventDefault();
        setRecentBillsOpen(true);
      } else if (!event.altKey && event.key === "F2" && !event.repeat) {
        event.preventDefault();
        openCheckout();
      } else if (!event.altKey && event.key === "F4" && !event.repeat) {
        event.preventDefault();
        handleModeChange(mode === "retail" ? "wholesale" : "retail");
      } else if (!event.altKey && event.key === "F6" && !event.repeat) {
        event.preventDefault();
        setMobileTab("bill");
        const field = document.getElementById("pos-customer-input");
        if (field?.getClientRects().length) field.focus({ preventScroll: true });
        else requestAnimationFrame(() => document.getElementById("pos-customer-input")?.focus({ preventScroll: true }));
      } else if (!event.altKey && event.key === "F7" && !event.repeat && cart.length > 0) {
        event.preventDefault();
        setMobileTab("bill");
        requestAnimationFrame(() => {
          const discount = document.getElementById("pos-discount-toggle");
          discount?.click();
          discount?.focus();
        });
      } else if (!event.altKey && event.key === "F8" && !event.repeat) {
        event.preventDefault();
        handleHoldBill();
      } else if (!event.altKey && event.key === "/" && (!editing || emptySearch)) {
        event.preventDefault();
        setMobileTab("shelf");
        requestAnimationFrame(() => document.getElementById("pos-search-input")?.focus());
      } else if (!event.altKey && (!editing || emptySearch) && (event.key === "+" || event.key === "-")) {
        const line = cart.find((item) => `${item.productId}:${item.unitName}` === activeLineKey);
        if (line) {
          event.preventDefault();
          if (event.key === "-" && line.quantity <= 1) removeBillLine(line.productId, line.unitName);
          else updateQuantity(line.productId, line.unitName, event.key === "+" ? 1 : -1, false);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cart, mode, pinnedCustomerId, cartDiscount, checkoutOpen, counterDialogOpen, activeLineKey, updateQuantity, pricing.ready, pricing.error, availableStock, productsById, t]);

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
      <h1 className="sr-only">{t("Counter", "बिक्री")}</h1>
      <div className="shrink-0" inert={checkoutOpen}>
        <HeldBillsBar
          heldBills={heldBills}
          onRestore={handleRestoreHeldBill}
          onRemove={removeHeldBill}
        />
      </div>

      {/* Phone View Mode Toggle (< 768px only) */}
      <div className="shrink-0 flex md:hidden items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-1">
        <button
          type="button"
          onClick={() => setMobileTab("shelf")}
          disabled={checkoutOpen}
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
            <span className="ml-1.5 rounded-full bg-accent px-1.5 py-0.2 text-xs font-bold text-accent-foreground">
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
            checkoutOpen ? "hidden" : mobileTab !== "shelf" && "hidden md:flex"
          )}
        >
          <ProductShelf
            disabled={checkoutOpen}
            products={products}
            quickIds={[...new Set([...recentIds, ...frequentIds])]}
            mode={mode}
            onModeChange={handleModeChange}
            availableStock={availableStock}
            onAddToCart={(product, unit) => {
              if (!addProduct(product, unit)) return false;
              playScanBeep();
              if (window.matchMedia("(min-width: 768px) and (pointer: fine)").matches) {
                document.getElementById("pos-search-input")?.focus({ preventScroll: true });
              }
              return true;
            }}
            onOpenScanner={() => {
              if (scanDialogOpen) {
                setScanDialogOpen(false);
                setScanCameraActive(false);
              } else {
                setScanDialogOpen(true);
                setScanCameraActive(true);
              }
            }}
            scannerOpen={scanDialogOpen}
            onOpenReturn={() => setReturnDialogOpen(true)}
            onOpenQuickAdd={(queryOrName) => {
              setQuickAddName(queryOrName || "");
              setQuickAddBarcode("");
            }}
            onOpenRecentBills={() => setRecentBillsOpen(true)}
            scanFlash={scanFlash}
          />
        </div>

        {checkoutOpen && (
          <div className="order-last min-w-0 md:order-none md:col-span-7 md:h-full md:min-h-0">
            <PaymentPanel
              cart={pricing.lines}
              products={products}
              customers={customers}
              pinnedCustomerId={pinnedCustomerId}
              mode={mode}
              panMode={panMode}
              onPanModeChange={setPanMode}
              isOpen={checkoutOpen}
              onClose={() => setCheckoutOpen(false)}
              pendingCheckout={pendingCheckout}
              onPendingCheckoutChange={updatePendingCheckout}
              onSaleSaved={() => {
                setRecentIds((previous) => [...new Set([...cart.map((line) => line.productId), ...previous])].slice(0, 8));
                // Clear the durable draft before dropping the retry token.
                try {
                  localStorage.removeItem(CART_STORAGE_KEY);
                  localStorage.removeItem(PINNED_CUSTOMER_STORAGE_KEY);
                } catch {}
                setPinnedCustomerId(null);
                clearCart();
              }}
              pricingReady={pricing.ready}
              onPricingChanged={() => {
                pricing.refresh();
                setCheckoutOpen(false);
              }}
              onCustomerChange={setPinnedCustomerId}
              onCustomerCreated={(customer) => setLocalCustomers((previous) => [customer, ...previous])}
              onSaleComplete={() => {
                setPanMode(false);
                setPinnedCustomerId(null);
                setMobileTab("shelf");
                setCartDiscount({ type: "none", value: 0 });
                setCheckoutOpen(false);
                router.refresh();
              }}
              initialDiscount={cartDiscount}
              paymentQrDataUrl={paymentQrDataUrl}
              receiptWidthMm={receiptWidthMm}
              receiptLogoUrl={receiptLogoUrl}
            />
          </div>
        )}

        {/* The bill remains visible alongside payment. */}
        <div
          className={cn(
            "relative md:col-span-5 xl:col-span-5 md:h-full md:min-h-0 md:overflow-hidden flex flex-col",
            mobileTab !== "bill" && "hidden md:flex"
          )}
        >
          {/* Live Bill Register */}
          <div className="h-full md:min-h-0 md:overflow-hidden">
            <CartPanel
              cart={pricing.lines}
              products={products}
              customers={customers}
              pinnedCustomerId={pinnedCustomerId}
              mode={mode}
              onCustomerChange={setPinnedCustomerId}
              onCustomerCreated={(customer) => setLocalCustomers((previous) => [customer, ...previous])}
              onUpdateQuantity={updateQuantity}
              onUpdateRate={updateRate}
              pricingReady={pricing.ready}
              pricingError={pricing.error}
              onRefreshPricing={pricing.refresh}
              onChangeUnit={changeUnit}
              onRemoveLine={removeBillLine}
              onClearCart={() => {
                if (pricing.lines.length && pricing.lines.every((line) => line.quote)) {
                  void recordDiscardedPricing({
                    items: pricing.lines.map(({ productId, quantity, unitName }) => ({ productId, quantity, unitName })),
                    tokens: pricing.lines.map((line) => line.quote!.token),
                    customerId: pinnedCustomerId, type: mode === "wholesale" ? "WHOLESALE" : "RETAIL", vat: panMode,
                  }).catch(() => {});
                }
                billRevision.current += 1;
                clearCart();
                setCartDiscount({ type: "none", value: 0 });
              }}
              onRestoreCart={(restored) => setCart(restored)}
              discount={cartDiscount}
              onUpdateDiscount={setCartDiscount}
              onHoldBill={handleHoldBill}
              onOpenCheckout={openCheckout}
              lastAddedKey={lastAddedKey}
              selectedLineKey={activeLineKey}
              onSelectLine={setSelectedLineKey}
              readOnly={checkoutOpen}
              previewBillNo={previewBillNo}
            />
          </div>
        </div>
      </div>

      {/* Floating Checkout Bar for Mobile when Shelf tab is visible */}
      {mobileTab === "shelf" && cart.length > 0 && !checkoutOpen && (
        <div className="mobile-checkout-shortcut md:hidden fixed left-[calc(0.75rem+env(safe-area-inset-left))] right-[calc(0.75rem+env(safe-area-inset-right))] z-20">
          <Button
            size="lg"
            disabled={!pricing.ready && !pricing.error}
            onClick={() => pricing.error ? setMobileTab("bill") : openCheckout()}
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
      {scanDialogOpen && <ScannerSheet
        open={scanDialogOpen}
        onOpenChange={(v) => {
          setScanDialogOpen(v);
          if (!v) setScanCameraActive(false);
        }}
        active={scanCameraActive}
        onActiveChange={setScanCameraActive}
        onDetected={(code) => {
          const match = products.find((p) => p.barcode && p.barcode.trim() === code.trim());
          if (match) {
            addProduct(match);
            playScanBeep();
          } else {
            setQuickAddBarcode(code);
          }
        }}
        labelForCode={(code) => {
          const match = products.find((p) => p.barcode && p.barcode.trim() === code.trim());
          return match?.name ?? null;
        }}
      />}

      {/* Quick Add Product Dialog (for unknown scanned barcodes or manual counter addition) */}
      {(quickAddBarcode !== null || quickAddName !== null) && <ProductQuickAddDialog
        open={quickAddBarcode !== null || quickAddName !== null}
        barcode={quickAddBarcode ?? ""}
        initialName={quickAddName ?? ""}
        existingCategories={Array.from(new Set(products.map((p) => p.category).filter(Boolean)))}
        onCreated={(newProduct) => {
          setLocalProducts((prev) => [newProduct, ...prev]);
          addProduct(newProduct);
          setQuickAddBarcode(null);
          setQuickAddName(null);
          playSuccessChime();
          toast.success(
            lang === "ne"
              ? `${newProduct.name} क्याटलग र बिलमा थपियो`
              : `Added ${newProduct.name} to catalog and bill`
          );
        }}
        onCancel={() => {
          setQuickAddBarcode(null);
          setQuickAddName(null);
        }}
        resumeScan={false}
      />}

      {/* Quick Return & Exchange Dialog */}
      {returnDialogOpen && <CounterReturnDialog
        isOpen={returnDialogOpen}
        initialBillId={returnBillId}
        onClose={() => { setReturnDialogOpen(false); setReturnBillId(null); }}
        onSuccess={() => router.refresh()}
      />}

      {/* Recent Counter Bills Recall & Reprint Dialog */}
      {recentBillsOpen && <RecentBillsDialog
        open={recentBillsOpen}
        onReturnBill={(id) => {
          setRecentBillsOpen(false);
          setReturnBillId(id);
          setReturnDialogOpen(true);
        }}
        onClose={() => setRecentBillsOpen(false)}
        paymentQrDataUrl={paymentQrDataUrl}
        receiptWidthMm={receiptWidthMm}
        receiptLogoUrl={receiptLogoUrl}
      />}
    </div>
  );
}
