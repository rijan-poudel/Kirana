import type { Prisma } from "@prisma/client";
import { round2 } from "@/lib/format";

/** Net physical demand from completed sales and standalone stock issues.
 * Only returns actually put back on the shelf reduce the sales demand, and
 * only when linked to a sale in the same lookback window. Damage, counts,
 * cancelled deliveries and supplier returns are not customer demand. */
export async function loadReorderDemand(db: Pick<Prisma.TransactionClient, "transactionItem" | "returnItem" | "stockMove">, cutoff: Date) {
  const saleFilter = { createdAt: { gte: cutoff }, cancelledAt: null, type: { in: ["RETAIL", "WHOLESALE"] } };
  const [sales, returns, issues] = await Promise.all([
    db.transactionItem.groupBy({
      by: ["productId"], where: { transaction: saleFilter }, _sum: { quantity: true },
    }),
    db.returnItem.groupBy({
      by: ["productId"],
      where: { restock: true, returnRecord: { transaction: saleFilter } },
      _sum: { quantity: true },
    }),
    db.stockMove.groupBy({
      by: ["productId"], where: { reason: "STOCK_OUT", delta: { lt: 0 }, createdAt: { gte: cutoff } },
      _sum: { delta: true },
    }),
  ]);
  const demand = new Map(sales.map(row => [row.productId, row._sum.quantity ?? 0]));
  for (const row of returns) demand.set(row.productId, Math.max(0, (demand.get(row.productId) ?? 0) - (row._sum.quantity ?? 0)));
  for (const row of issues) demand.set(row.productId, (demand.get(row.productId) ?? 0) - (row._sum.delta ?? 0));
  return new Map(Array.from(demand, ([id, quantity]) => [id, round2(Math.max(0, quantity))]));
}
