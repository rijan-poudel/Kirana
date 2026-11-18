import type { CartLine } from "@/hooks/use-cart";

/** Browser drafts are untrusted and can outlive the code that wrote them. */
export function restoreCartDraft(raw: string | null, onDamage?: () => void): CartLine[] {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { onDamage?.(); return []; }
  if (!Array.isArray(parsed)) { onDamage?.(); return []; }

  const lines = parsed.flatMap((entry): CartLine[] => {
    if (!entry || typeof entry !== "object" ||
        typeof entry.productId !== "string" || !entry.productId.trim() ||
        typeof entry.unitName !== "string" || !entry.unitName.trim() ||
        typeof entry.quantity !== "number" || !Number.isFinite(entry.quantity) || entry.quantity <= 0 ||
        typeof entry.rate !== "number" || !Number.isFinite(entry.rate) || entry.rate < 0) return [];

    let priceSelection: CartLine["priceSelection"];
    const selection = entry.priceSelection;
    if (selection?.kind === "standard") priceSelection = { kind: "standard" };
    else if (selection?.kind === "manual") {
      priceSelection = { kind: "manual", ...(typeof selection.reason === "string" ? { reason: selection.reason } : {}) };
    } else if (selection?.kind === "suggested" && typeof selection.token === "string" && selection.token) {
      priceSelection = { kind: "suggested", token: selection.token };
    }

    // Restore the cashier's exact units and rates. Never restore old pricing
    // quotes as permission to pay; the live pricing hook checks them again.
    return [{ productId: entry.productId, unitName: entry.unitName,
      quantity: entry.quantity, rate: entry.rate,
      ...(priceSelection ? { priceSelection } : {}) }];
  });
  if (lines.length !== parsed.length) onDamage?.();
  return lines;
}
