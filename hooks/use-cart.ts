"use client";

import { useEffect, useRef, useState } from "react";
import type { PriceMode, ProductCardData } from "@/lib/types";
export interface CartLine {
  productId: string;
  quantity: number;
  unitName: string;
  rate: number;
}
import { CART_STORAGE_KEY } from "@/lib/constants";
import { round2 } from "@/lib/format";

export function unitOptions(product: ProductCardData) {
  return [
    { name: product.baseUnit, factor: 1 },
    ...product.units.map((u) => ({ name: u.name, factor: u.factor })),
  ];
}

export function unitFactor(product: ProductCardData, unitName: string) {
  return unitOptions(product).find((u) => u.name === unitName)?.factor ?? 1;
}

export function defaultRate(
  product: ProductCardData,
  unitName: string,
  mode: PriceMode
): number {
  const price = mode === "wholesale" ? product.wholesalePrice : product.retailPrice;
  return round2(price * unitFactor(product, unitName));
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
      const savedCart = localStorage.getItem(CART_STORAGE_KEY);
      if (savedCart) {
        const parsed = JSON.parse(savedCart);
        if (Array.isArray(parsed)) {
          setCart(parsed);
        }
      }
      const savedPinned = localStorage.getItem("milan_pinned_customer");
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
    try {
      if (!pinnedCustomerId) {
        localStorage.removeItem("milan_pinned_customer");
      } else {
        localStorage.setItem("milan_pinned_customer", pinnedCustomerId);
      }
    } catch {}
  }, [pinnedCustomerId]);

  function addToCart(
    product: ProductCardData,
    chosenUnit?: string,
    overrideRate?: number
  ) {
    const unitName = chosenUnit ?? product.baseUnit;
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
      return [...prev, { productId: product.id, unitName, quantity: 1, rate }];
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

  function updateRate(productId: string, unitName: string, rate: number) {
    setCart((prev) =>
      prev.map((l) => {
        if (l.productId === productId && l.unitName === unitName) {
          return { ...l, rate: round2(Math.max(0, rate)) };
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
          ? { ...l, unitName: newUnit, rate: newDefaultRate }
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
