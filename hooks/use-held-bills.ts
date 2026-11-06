"use client";

import { useEffect, useState } from "react";
import type { CartDiscountState, PriceMode, ProductCardData } from "@/lib/types";
import { cartLineTotal, type CartLine } from "@/hooks/use-cart";
import { round2 } from "@/lib/format";

export interface HeldBill {
  id: string;
  label: string;
  mode: PriceMode;
  cart: CartLine[];
  /** Net total after discount — what the customer will actually be charged. */
  total: number;
  heldAt: number;
  customerId?: string | null;
  discount?: CartDiscountState | null;
}

const STORAGE_KEY = "milan_held_bills";

export function useHeldBills(products: ProductCardData[]) {
  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [hydrated, setHydrated] = useState(false);

  // Restore on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setHeldBills(parsed);
        }
      }
    } catch {
    } finally {
      setHydrated(true);
    }
  }, []);

  // Save changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (heldBills.length === 0) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(heldBills));
      }
    } catch {}
  }, [heldBills, hydrated]);

  function holdCurrentBill(
    cart: CartLine[],
    mode: PriceMode,
    customerId?: string | null,
    discount?: CartDiscountState | null
  ): HeldBill | null {
    if (cart.length === 0) return null;

    // Pick the most expensive line to name the bill
    let highestValue = -1;
    let topName = "General Bill";

    for (const line of cart) {
      const prod = products.find((p) => p.id === line.productId);
      const val = line.quantity * line.rate;
      if (val > highestValue && prod) {
        highestValue = val;
        topName = prod.name;
      }
    }

    const grossTotal = round2(
      cart.reduce((sum, line) => sum + cartLineTotal(line), 0)
    );
    const activeDiscount =
      discount && discount.type !== "none" && discount.value > 0 ? discount : null;
    const discountAmount = activeDiscount
      ? Math.min(
          grossTotal,
          activeDiscount.type === "percent"
            ? round2((grossTotal * activeDiscount.value) / 100)
            : round2(activeDiscount.value)
        )
      : 0;

    const newHeld: HeldBill = {
      id: "held_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      label: topName,
      mode,
      cart: [...cart],
      total: round2(grossTotal - discountAmount),
      heldAt: Date.now(),
      customerId,
      discount: activeDiscount,
    };

    setHeldBills((prev) => [newHeld, ...prev]);
    return newHeld;
  }

  function restoreHeldBill(heldId: string): HeldBill | undefined {
    const bill = heldBills.find((b) => b.id === heldId);
    if (!bill) return undefined;
    setHeldBills((prev) => prev.filter((b) => b.id !== heldId));
    return bill;
  }

  function removeHeldBill(heldId: string) {
    setHeldBills((prev) => prev.filter((b) => b.id !== heldId));
  }

  function clearAllHeld() {
    setHeldBills([]);
  }

  return {
    heldBills,
    holdCurrentBill,
    restoreHeldBill,
    removeHeldBill,
    clearAllHeld,
  };
}
