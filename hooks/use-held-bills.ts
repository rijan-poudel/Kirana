"use client";

import { useEffect, useRef, useState } from "react";
import type { CartDiscountState, PriceMode, ProductCardData } from "@/lib/types";
import type { CartLine } from "@/hooks/use-cart";
import { heldBillTotal, restoreHeldBillDrafts } from "@/lib/held-bill-draft";
import { restoreCartDraft } from "@/lib/cart-draft";
import { toast } from "sonner";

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
  const latest = useRef<HeldBill[]>([]);
  const hydrated = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const restored = restoreHeldBillDrafts(raw, () => {
        try { localStorage.setItem(`${STORAGE_KEY}-damaged`, raw!); } catch {}
        queueMicrotask(() => toast.warning("Check held bills / थाँती बिल जाँच्नुहोस्", {
          id: "held-bill-recovery", duration: Infinity, closeButton: true,
          description: "Damaged held bills could not be restored. Their original draft was kept where storage is available. केही थाँती बिल फर्काउन सकिएन।",
        }));
      });
      latest.current = restored;
      setHeldBills(restored);
    } catch {
      queueMicrotask(() => toast.error("Could not load held bills / थाँती बिल खोल्न सकिएन", { id: "held-bill-storage" }));
      return;
    }
    hydrated.current = true;
  }, []);

  // Complete storage first. Callers may clear or replace the active bill only
  // after this succeeds. The ref also keeps rapid actions on the latest list.
  function save(next: HeldBill[]): boolean {
    if (!hydrated.current) {
      toast.error("Held bills are unavailable. Try again. / थाँती बिल उपलब्ध छैन। फेरि प्रयास गर्नुहोस्।", { id: "held-bill-storage" });
      return false;
    }
    try {
      if (next.length === 0) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      toast.error("Could not save held bills / थाँती बिल सुरक्षित गर्न सकिएन", {
        id: "held-bill-storage", duration: Infinity, closeButton: true,
        description: "Your current bill has not been switched or cleared. Please try again. चालु बिल फेरिएको वा हटाइएको छैन। फेरि प्रयास गर्नुहोस्।",
      });
      return false;
    }
    latest.current = next;
    setHeldBills(next);
    return true;
  }

  function makeHeldBill(
    cart: CartLine[], mode: PriceMode, customerId?: string | null, discount?: CartDiscountState | null,
  ): HeldBill | null {
    if (cart.length === 0) return null;
    let damaged = false;
    const snapshot = restoreCartDraft(JSON.stringify(cart), () => { damaged = true; });
    if (damaged) return null;
    let highestValue = -1;
    let topName = "General Bill";
    for (const line of snapshot) {
      const product = products.find((item) => item.id === line.productId);
      const value = line.quantity * line.rate;
      if (value > highestValue && product) { highestValue = value; topName = product.name; }
    }
    const activeDiscount = discount && discount.type !== "none" && discount.value > 0 ? { ...discount } : null;
    const total = heldBillTotal(snapshot, activeDiscount);
    if (!Number.isFinite(total)) return null;
    return {
      id: "held_" + Date.now().toString(36) + crypto.getRandomValues(new Uint32Array(2)).join("_"),
      label: topName, mode, cart: snapshot, total, heldAt: Date.now(), customerId, discount: activeDiscount,
    };
  }

  function holdCurrentBill(
    cart: CartLine[],
    mode: PriceMode,
    customerId?: string | null,
    discount?: CartDiscountState | null
  ): HeldBill | null {
    const bill = makeHeldBill(cart, mode, customerId, discount);
    if (!bill || !save([bill, ...latest.current])) return null;
    return bill;
  }

  function restoreHeldBill(heldId: string, current?: {
    cart: CartLine[]; mode: PriceMode; customerId?: string | null; discount?: CartDiscountState | null;
  }): HeldBill | undefined {
    const bill = latest.current.find((item) => item.id === heldId);
    if (!bill) return undefined;
    const remaining = latest.current.filter((item) => item.id !== heldId);
    if (current?.cart.length) {
      const parked = makeHeldBill(current.cart, current.mode, current.customerId, current.discount);
      if (!parked) return undefined;
      remaining.unshift(parked);
    }
    // Switching bills is one storage write, including parking the current one.
    if (!save(remaining)) return undefined;
    return bill;
  }

  function removeHeldBill(heldId: string) {
    save(latest.current.filter((bill) => bill.id !== heldId));
  }

  function clearAllHeld() {
    save([]);
  }

  return {
    heldBills,
    holdCurrentBill,
    restoreHeldBill,
    removeHeldBill,
    clearAllHeld,
  };
}
