export const BILL_NO_WIDTH = 5;

export function padBillNo(value: number): string {
  return String(value).padStart(BILL_NO_WIDTH, "0");
}

/** Any non-numeric or unparsable stored value counts as "no number yet". */
export function parseBillNo(value: string | null | undefined): number {
  const parsed = value ? Number.parseInt(value, 10) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Did this unique-constraint failure come from a bill number? */
export function isBillNoCollision(error: unknown): boolean {
  const code = (error as { code?: unknown })?.code;
  if (code !== "P2002") return false;
  const target = (error as { meta?: { target?: unknown } })?.meta?.target;
  return JSON.stringify(target ?? "").includes("billNumber");
}

/**
 * What to print for a bill, without any "#" — the receipt number when one was
 * assigned, else the tail of the row id.
 *
 * Not every row has a number: payment rows are never numbered, and sales saved
 * before automatic numbering existed have a null billNumber. Those keep the old
 * id-suffix rather than rendering a blank on the receipt the customer is holding.
 */
export function receiptLabel(
  billNumber: string | null | undefined,
  rowId: string,
): string {
  return billNumber || rowId.slice(-8).toUpperCase();
}
