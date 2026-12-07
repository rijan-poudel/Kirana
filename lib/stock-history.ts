import type { Prisma } from "@prisma/client";
import { nepalDateRange } from "@/lib/nepal-billing-date";

export const STOCK_HISTORY_REASONS = [
  ["STOCK_IN", "Stock in", "स्टक दाखिला"],
  ["STOCK_OUT", "Stock out", "स्टक निकासा"],
  ["EXPIRED", "Expired goods", "म्याद सकिएको"],
  ["PURCHASE", "Received stock", "स्टक थपिएको"],
  ["SALE", "Sale", "बिक्री"],
  ["DAMAGE", "Damage", "नोक्सानी"],
  ["RETURN", "Return", "फिर्ता"],
  ["ADJUST", "Adjustment", "मिलान"],
  ["COUNT", "Stock count", "स्टक गणना"],
  ["OPENING", "Opening stock", "सुरुको स्टक"],
  ["DELIVERY", "Delivery", "ढुवानी"],
  ["VOID", "Voided bill", "रद्द बिल"],
] as const;

type HistoryParams = { product?: unknown; q?: unknown; reason?: unknown; from?: unknown; to?: unknown };

export function stockHistoryFilter(params: HistoryParams) {
  const product = typeof params.product === "string" ? params.product.slice(0, 100) : "";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const reason = STOCK_HISTORY_REASONS.find(([value]) => value === params.reason)?.[0] ?? "";
  const from = typeof params.from === "string" ? params.from : "";
  const to = typeof params.to === "string" ? params.to : "";
  const dateRange = from || to ? nepalDateRange(from, to) : undefined;
  const valid = dateRange !== null && (!params.reason || !!reason);
  const where: Prisma.StockMoveWhereInput = {
    productId: product || undefined,
    reason: reason || undefined,
    OR: query ? [{ product: { name: { contains: query } } }, { note: { contains: query } }] : undefined,
    createdAt: dateRange ?? undefined,
    ...(valid ? {} : { id: { in: [] } }),
  };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries({ product, q: query, reason, from, to })) if (value) search.set(key, value);
  return { product, query, reason, from, to, valid, where, search };
}
