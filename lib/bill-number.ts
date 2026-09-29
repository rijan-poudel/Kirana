/**
 * Sequential, human-readable, never-repeating bill numbers.
 *
 * Two separate series exist — one for sales bills (`Transaction`) and one for
 * vendor bills (`PurchaseBill`) — but the rules are identical, so the rules
 * live here and each caller only supplies its own table.
 *
 * Zero-padded to a fixed width on purpose: it sorts numerically as plain text
 * (so "the highest so far" is one indexed `orderBy`, not a table scan) and it
 * can be read out over the phone to an accountant without ambiguity.
 */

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

const RETRIES = 12;

/**
 * Runs `attempt` with an unused bill number and returns its result.
 *
 * The unique index is the actual guarantee that two bills never share a number;
 * this only picks a tidy one. When a save loses a race it takes the next number
 * *above the one just taken* rather than re-reading the same maximum, and the
 * jittered pause stops a batch of racing saves from re-colliding in lockstep.
 * Anything that is not a bill-number collision is rethrown untouched, so a real
 * duplicate (same vendor PAN + same printed number) still surfaces as an error.
 */
export async function withUniqueBillNo<T>(
  highest: () => Promise<number>,
  attempt: (billNumber: string) => Promise<T>,
): Promise<T> {
  let floor = 0;
  for (let retry = 0; ; retry += 1) {
    try {
      return await attempt(padBillNo(Math.max(await highest(), floor) + 1));
    } catch (error) {
      if (!isBillNoCollision(error) || retry >= RETRIES) throw error;
      // Whatever we just tried is taken now, so the next attempt starts above it.
      floor = Math.max(await highest(), floor) + 1;
      await new Promise((resolve) => setTimeout(resolve, 5 + Math.random() * 20));
    }
  }
}
