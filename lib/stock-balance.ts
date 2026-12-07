import type { Prisma } from "@prisma/client";
import { round2 } from "@/lib/format";

export class StockBalanceError extends Error {}

type Options = {
  expected?: number;
  counted?: number;
  supplierId?: string;
  restoreArchived?: boolean;
};

/**
 * Transaction-scoped stock balance write. The caller must also post its ledger
 * row in the same transaction (or use postStockDelta).
 * Compare-and-set prevents a count or concurrent issue from overwriting stock.
 */
export async function changeStockBalance(
  tx: Prisma.TransactionClient,
  productId: string,
  delta: number,
  options: Options = {},
) {
  const product = await tx.product.findUniqueOrThrow({ where: { id: productId } });
  const current = product.stockQuantity;
  const restore = !!product.archivedAt && options.restoreArchived === true && delta > 0;
  if (product.archivedAt && !restore) throw new StockBalanceError(`${product.name} is archived. Restore it before changing stock.`);
  if (options.expected !== undefined && options.expected !== current) {
    throw new StockBalanceError(`Stock changed for ${product.name}. Refresh and try again.`);
  }
  const raw = current + delta;
  // Normalize ordinary two-decimal quantities without discarding historical
  // finer precision from older records.
  const next = options.counted ?? (
    Math.abs(current - round2(current)) < 1e-8 && Math.abs(delta - round2(delta)) < 1e-8
      ? round2(raw) : raw
  );
  if (!Number.isFinite(delta) || !Number.isFinite(next) || next < 0 ||
      !Number.isSafeInteger(Math.round(next * 100))) {
    throw new StockBalanceError(`Not enough stock or invalid quantity for ${product.name}.`);
  }
  const changed = await tx.product.updateMany({
    where: { id: productId, stockQuantity: current, archivedAt: product.archivedAt },
    data: { stockQuantity: next, ...(restore ? { archivedAt: null } : {}), ...(options.supplierId ? { supplierId: options.supplierId } : {}) },
  });
  if (changed.count !== 1) throw new StockBalanceError(`Stock changed for ${product.name}. Refresh and try again.`);
  if (restore) await tx.auditLog.create({ data: { action: "product_restore", summary: `Restored ${product.name} after a historical stock reversal`, detail: JSON.stringify({ productId, delta }) } });
  return { ...product, stockQuantity: next, archivedAt: restore ? null : product.archivedAt };
}

/** Keep the physical balance and its corresponding movement inseparable. */
export async function postStockDelta(
  tx: Prisma.TransactionClient,
  movement: Prisma.StockMoveUncheckedCreateInput,
  options: Options = {},
) {
  const historicalReversal = (movement.reason === "VOID" && movement.refType === "TRANSACTION") ||
    (movement.reason === "RETURN" && ["RETURN", "DELIVERY"].includes(movement.refType ?? ""));
  const updated = await changeStockBalance(tx, movement.productId, movement.delta, { ...options, restoreArchived: historicalReversal });
  await tx.stockMove.create({ data: movement });
  return updated;
}
