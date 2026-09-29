/**
 * A Transaction row is one of three kinds of money, distinguished by `type`:
 *
 *   RETAIL / WHOLESALE  a sale. totalAmount is what the bill came to,
 *                       paidAmount is what was handed over now, and the
 *                       difference landed on the customer's khata.
 *   PAYMENT             cash handed *to* the shop against a khata.
 *   PAYOUT              cash handed *back* to a customer who had overpaid —
 *                       an advance being refunded. Money leaves the drawer.
 *
 * The schema keeps `type` as free text (no Prisma enum), so every place that
 * asks "is this a sale?" or "did money move?" must go through the helpers here.
 * Scattering raw `type === "PAYMENT"` comparisons across the app is how a
 * refund silently starts counting as a sale, which would invent revenue and
 * corrupt the day report — so keep the strings confined to this file.
 */

export const SALE_TYPES = ["RETAIL", "WHOLESALE"] as const;
export const MONEY_IN_TYPE = "PAYMENT";
export const MONEY_OUT_TYPE = "PAYOUT";

/** Rows that are not a sale: cash in (PAYMENT) or cash back out (PAYOUT). */
export function isMoneyMovement(type: string): boolean {
  return type === MONEY_IN_TYPE || type === MONEY_OUT_TYPE;
}

/** A real bill. Everything billed/revenue/Cogs maths is only ever over these. */
export function isSaleType(type: string): boolean {
  return !isMoneyMovement(type);
}

/** Cash coming in from a customer (never includes refunds going back out). */
export function isMoneyIn(type: string): boolean {
  return type === MONEY_IN_TYPE;
}

/** Cash going back out to a customer. */
export function isMoneyOut(type: string): boolean {
  return type === MONEY_OUT_TYPE;
}

/**
 * Net customer money for a set of rows: what came in, less what went back out.
 * A refund is money leaving the drawer, so it must never be counted as cash in.
 */
export function netCashFromMovements(rows: { type: string; totalAmount: number }[]): number {
  return rows.reduce(
    (sum, row) => sum + (isMoneyOut(row.type) ? -row.totalAmount : row.totalAmount),
    0,
  );
}
