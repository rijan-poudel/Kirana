"use client";

import { useEffect, useRef, useState } from "react";
import type { PriceMode, ProductCardData } from "@/lib/types";
import type { PricingQuote } from "@/lib/pricing-types";
export interface CartLine {
  productId: string;
  quantity: number;
  unitName: string;
  rate: number;
  priceSelection?: { kind: "manual"; reason?: string } | { kind: "suggested"; token: string } | { kind: "standard" };
  quote?: PricingQuote;
  displayQuote?: PricingQuote; // Display only; never authorizes checkout.
  suggestionExpired?: boolean;
}
import { CART_STORAGE_KEY, PINNED_CUSTOMER_STORAGE_KEY } from "@/lib/constants";
import { catalogSellingRate, preferredSellingUnit } from "@/lib/selling-units";
import { round2 } from "@/lib/format";
import { restoreCartDraft } from "@/lib/cart-draft";
import { toast } from "sonner";

export function defaultRate(
  product: ProductCardData,
  unitName: string,
  mode: PriceMode
): number {
  return catalogSellingRate(product, unitName, mode);
}

export function cartLineTotal(line: CartLine) {
  return round2(line.quote
    ? line.rate / line.quote.factor * line.quote.baseQuantity
    : line.quantity * line.rate);
}

export function quoteAllowsPayment(quote: PricingQuote | undefined, subtotal: number, gross: number, net: number) {
  if (quote?.minimumSubtotal == null || quote.minimumContribution == null || gross <= 0) return false;
  const share = subtotal / gross;
  if (share * net + 1e-9 < quote.minimumSubtotal) return false;
  if (!quote.vat) return true;
  const retained = round2(net / 1.13) - net * quote.saleFeePercent / 100;
  return share * retained + 1e-9 >= quote.minimumContribution;
}

export interface CellDraft {
  key: string;
  field: "qty" | "rate";
  value: string;
}

export function useCart(products: ProductCardData[], mode: PriceMode) {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [pinnedCustomerId, setPinnedCustomerId] = useState<string | null>(null);
  const [cellDraft, setCellDraft] = useState<CellDraft | null>(null);
  const [lastAddedKey, setLastAddedKey] = useState<string | null>(null);

  // Restore cart and pinned customer from localStorage once on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      setCart(restoreCartDraft(raw, () => {
        // Preserve the original for recovery before normal persistence replaces
        // it. Never let a damaged line silently turn into an incomplete sale.
        try { localStorage.setItem(`${CART_STORAGE_KEY}-damaged`, raw!); } catch {}
        // Let the shared notification dock subscribe during the same mount.
        queueMicrotask(() => toast.warning("Check the restored bill / बिल जाँच्नुहोस्", {
          id: "cart-draft-recovery",
          description: "Some saved items could not be restored. Review the bill before payment. केही सामान फर्काउन सकिएन। भुक्तानीअघि बिल जाँच्नुहोस्।",
          duration: Infinity,
          closeButton: true,
        }));
      }));
    } catch {
      // An unavailable cart draft must not prevent restoring the customer.
    }
    try {
      const savedPinned = localStorage.getItem(PINNED_CUSTOMER_STORAGE_KEY);
      if (savedPinned) {
        setPinnedCustomerId(savedPinned);
      }
    } catch {
      // Storage unavailable or corrupted
    } finally {
      setCartHydrated(true);
    }
  }, []);

  // Persist cart to localStorage only after hydration
  useEffect(() => {
    if (!cartHydrated) return;
    try {
      if (cart.length === 0) {
        localStorage.removeItem(CART_STORAGE_KEY);
      } else {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
      }
    } catch {
      // Storage quota or disabled
    }
  }, [cart, cartHydrated]);

  // Persist pinned customer
  useEffect(() => {
    if (!cartHydrated) return;
    try {
      if (!pinnedCustomerId) {
        localStorage.removeItem(PINNED_CUSTOMER_STORAGE_KEY);
      } else {
        localStorage.setItem(PINNED_CUSTOMER_STORAGE_KEY, pinnedCustomerId);
      }
    } catch {}
  }, [pinnedCustomerId, cartHydrated]);

  function addToCart(
    product: ProductCardData,
    chosenUnit?: string,
    overrideRate?: number
  ) {
    const unitName = chosenUnit ?? preferredSellingUnit(product, mode);
    const rate = overrideRate ?? defaultRate(product, unitName, mode);
    const lineKey = `${product.id}:${unitName}`;

    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (l) => l.productId === product.id && l.unitName === unitName
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: round2(next[existingIdx].quantity + 1),
        };
        return next;
      }
      return [...prev, { productId: product.id, unitName, quantity: 1, rate, priceSelection: overrideRate === undefined ? { kind: "standard" } : { kind: "manual", reason: "Barcode price" } }];
    });

    setLastAddedKey(lineKey);
  }

  function removeFromCart(productId: string, unitName: string) {
    setCart((prev) =>
      prev.filter((l) => !(l.productId === productId && l.unitName === unitName))
    );
  }

  function updateQuantity(
    productId: string,
    unitName: string,
    val: number,
    isAbsolute = true
  ) {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.productId === productId && l.unitName === unitName) {
            const nextQty = round2(isAbsolute ? val : l.quantity + val);
            return { ...l, quantity: Math.max(0, nextQty) };
          }
          return l;
        })
        .filter((l) => l.quantity > 0)
    );
  }

  function updateRate(productId: string, unitName: string, rate: number, selection: CartLine["priceSelection"] = { kind: "manual" }) {
    setCart((prev) =>
      prev.map((l) => {
        if (l.productId === productId && l.unitName === unitName) {
          return { ...l, rate: round2(Math.max(0, rate)), priceSelection: selection };
        }
        return l;
      })
    );
  }

  function changeUnit(productId: string, oldUnit: string, newUnit: string) {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const newDefaultRate = defaultRate(product, newUnit, mode);

    setCart((prev) => {
      // If new unit already exists on bill, merge quantities
      const existingOther = prev.find(
        (l) => l.productId === productId && l.unitName === newUnit
      );
      const current = prev.find(
        (l) => l.productId === productId && l.unitName === oldUnit
      );
      if (!current) return prev;

      if (existingOther) {
        return prev
          .filter((l) => !(l.productId === productId && l.unitName === oldUnit))
          .map((l) =>
            l.productId === productId && l.unitName === newUnit
              ? { ...l, quantity: round2(l.quantity + current.quantity) }
              : l
          );
      }

      return prev.map((l) =>
        l.productId === productId && l.unitName === oldUnit
          ? { ...l, unitName: newUnit, rate: newDefaultRate, priceSelection: { kind: "standard" } }
          : l
      );
    });
  }

  function clearCart() {
    setCart([]);
    setCellDraft(null);
  }

  // Calculate bill totals
  const subtotal = round2(
    cart.reduce((sum, line) => sum + line.quantity * line.rate, 0)
  );

  return {
    cart,
    setCart,
    cartHydrated,
    pinnedCustomerId,
    setPinnedCustomerId,
    cellDraft,
    setCellDraft,
    lastAddedKey,
    setLastAddedKey,
    addToCart,
    removeFromCart,
    updateQuantity,
    updateRate,
    changeUnit,
    clearCart,
    subtotal,
  };
}
