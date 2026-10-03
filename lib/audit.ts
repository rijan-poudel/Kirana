import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

/**
 * The books' own trail (ROADMAP #23): one row per action that rewrites money
 * or stock, in plain sentences. Voids and bill edits write inside the same
 * transaction as the change so the trail can never disagree with the books;
 * standalone actions write after they succeed and never block the shop on a
 * logging hiccup.
 */

export type AuditTx = Prisma.TransactionClient;

/** Write through an open transaction — the audit row commits or rolls back
 *  together with the change it describes. */
export async function writeAuditTx(
  tx: AuditTx,
  action: string,
  summary: string,
  detail?: unknown,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      action,
      summary,
      detail: detail === undefined ? null : JSON.stringify(detail),
    },
  });
}

/** Write after a successful standalone action — best-effort by design. */
export async function writeAudit(action: string, summary: string, detail?: unknown): Promise<void> {
  try {
    await writeAuditTx(prisma, action, summary, detail);
  } catch (error) {
    console.error("audit write failed:", action, error);
  }
}

/** "3 kg Rice, 2 pcs Oil" — the line summary used across void/edit entries. */
export function describeItems(items: { quantity: number; unitName?: string | null; productName: string }[]): string {
  return (
    items
      .slice(0, 6)
      .map((i) => `${i.quantity} ${i.unitName || ""} ${i.productName}`.replace(/\s+/g, " ").trim())
      .join(", ") + (items.length > 6 ? `, +${items.length - 6} more` : "")
  );
}
