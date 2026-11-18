import type { HeldBill } from "@/hooks/use-held-bills";
import type { CartDiscountState } from "@/lib/types";
import { restoreCartDraft } from "./cart-draft";
import { round2 } from "./format";

export function heldBillTotal(cart: HeldBill["cart"], discount?: CartDiscountState | null): number {
  const gross = round2(cart.reduce((sum, line) => sum + line.quantity * line.rate, 0));
  const deduction = discount && discount.type !== "none" && discount.value > 0
    ? discount.type === "percent" ? round2(gross * discount.value / 100) : round2(discount.value)
    : 0;
  return round2(gross - Math.min(gross, deduction));
}

/** A damaged held bill is kept out of the list as a whole, never partly sold. */
export function restoreHeldBillDrafts(raw: string | null, onDamage?: () => void): HeldBill[] {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { onDamage?.(); return []; }
  if (!Array.isArray(parsed)) { onDamage?.(); return []; }
  const ids = new Set<string>();
  const bills = parsed.flatMap((entry): HeldBill[] => {
    if (!entry || typeof entry !== "object" ||
        typeof entry.id !== "string" || !entry.id.trim() || ids.has(entry.id) ||
        typeof entry.label !== "string" || !entry.label.trim() ||
        !["retail", "wholesale"].includes(entry.mode) ||
        typeof entry.heldAt !== "number" || !Number.isFinite(entry.heldAt) || entry.heldAt < 0 ||
        (entry.customerId != null && (typeof entry.customerId !== "string" || !entry.customerId.trim())) ||
        !Array.isArray(entry.cart) || entry.cart.length === 0) return [];
    const discount = entry.discount;
    if (discount != null && (typeof discount !== "object" ||
        !["none", "flat", "percent"].includes(discount.type) ||
        typeof discount.value !== "number" || !Number.isFinite(discount.value) || discount.value < 0 ||
        (discount.note != null && typeof discount.note !== "string"))) return [];
    let damaged = false;
    const cart = restoreCartDraft(JSON.stringify(entry.cart), () => { damaged = true; });
    if (damaged) return [];
    const total = heldBillTotal(cart, discount);
    if (!Number.isFinite(total)) return [];
    ids.add(entry.id);
    return [{ id: entry.id, label: entry.label, mode: entry.mode, heldAt: entry.heldAt,
      customerId: entry.customerId ?? null, discount: discount ?? null, cart, total }];
  });
  if (bills.length !== parsed.length) onDamage?.();
  return bills;
}
