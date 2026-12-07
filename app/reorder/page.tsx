import prisma from "@/lib/prisma";
import { loadReorderDemand } from "@/lib/reorder-demand";
import ReorderClient from "./reorder-client";
import type { ProductCardData } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata = { title: "Reorder Sheet" };

const LOOKBACK_DAYS = 30;

export default async function ReorderPage() {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - LOOKBACK_DAYS);

  const [products, velocity, suppliers, stockMoves, outstanding] = await Promise.all([
    prisma.product.findMany({
      where: { archivedAt: null, stockQuantity: { lte: prisma.product.fields.lowStockAt } },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      include: { units: { orderBy: { factor: "desc" } }, supplier: { select: { name: true } } },
    }),
    loadReorderDemand(prisma, cutoff),
    prisma.supplier.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true, balance: true },
    }),
    prisma.$queryRaw<{ productId: string; supplierId: string | null }[]>`
      SELECT p.id AS productId, (
        SELECT m.supplierId
        FROM "StockMove" m
        WHERE m.productId = p.id AND m.supplierId IS NOT NULL
        ORDER BY m.createdAt DESC, m.id DESC
        LIMIT 1
      ) AS supplierId
      FROM "Product" p
      WHERE p.archivedAt IS NULL AND p.stockQuantity <= p.lowStockAt
    `,
    prisma.$queryRaw<{ productId: string; quantity: number }[]>`
      SELECT line.productId, SUM(line.quantity - line.receivedQuantity) AS quantity
      FROM "SupplierOrder" orders
      JOIN "SupplierOrderLine" line ON line.orderId = orders.id
      WHERE orders.status = 'OPEN'
      GROUP BY line.productId
    `,
  ]);

  const productData: ProductCardData[] = products.map((p) => ({
    id: p.id,
    supplierId: p.supplierId,
    supplierName: p.supplier?.name ?? null,
    name: p.name,
    category: p.category,
    barcode: p.barcode,
    retailPrice: p.retailPrice,
    wholesalePrice: p.wholesalePrice,
    costPrice: p.costPrice,
    sellAs: p.sellAs as ProductCardData["sellAs"],
    stockQuantity: p.stockQuantity,
    baseUnit: p.baseUnit,
    lowStockAt: p.lowStockAt,
    manufacturingDate: p.manufacturingDate ? p.manufacturingDate.toISOString() : null,
    expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
    units: p.units.map((u) => ({ id: u.id, name: u.name, factor: u.factor, usage: u.usage, wholesaleOnly: u.wholesaleOnly, wholesalePrice: u.wholesalePrice, retailPrice: u.retailPrice })),
    imageUrl: p.imageUrl,
  }));

  const productSupplierMap: Record<string, string> = {};
  for (const move of stockMoves) {
    if (move.productId && move.supplierId && !productSupplierMap[move.productId]) {
      productSupplierMap[move.productId] = move.supplierId;
    }
  }

  for (const product of products) {
    if (product.supplierId) productSupplierMap[product.id] = product.supplierId;
  }

  return (
    <ReorderClient
      products={productData}
      velocity={velocity}
      suppliers={suppliers}
      productSupplierMap={productSupplierMap}
      onOrder={Object.fromEntries(outstanding.map((line) => [line.productId, line.quantity]))}
    />
  );
}
