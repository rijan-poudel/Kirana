import prisma from "@/lib/prisma";
import { round2 } from "@/lib/format";
import InventoryClient from "./inventory-client";
import type { ProductCardData } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stock" };

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    receive?: string;
    qty?: string;
    unit?: string;
    filter?: string;
    search?: string;
    returnTo?: string;
  }>;
}) {
  const params = await searchParams;
  const receiveId = params.receive ?? "";
  const receiveQty = params.qty ? Number(params.qty) : 0;
  const receiveUnit = params.unit ?? "";
  const initialFilter = params.filter ?? "all";
  const initialSearch = params.search ?? "";
  const returnTo = params.returnTo === "/reorder" ? "/reorder" : "";

  const [products, suppliers] = await Promise.all([
    prisma.product.findMany({
      orderBy: [{ category: "asc" }, { name: "asc" }],
      include: { units: { orderBy: { factor: "desc" } } },
    }),
    prisma.supplier.findMany({ orderBy: { name: "asc" } }),
  ]);

  const productData: ProductCardData[] = products.map((p) => ({
    id: p.id,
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
    manufacturingDate: p.manufacturingDate?.toISOString() ?? null,
    expiryDate: p.expiryDate?.toISOString() ?? null,
    units: p.units.map((u) => ({ id: u.id, name: u.name, factor: u.factor, wholesaleOnly: u.wholesaleOnly, wholesalePrice: u.wholesalePrice, usage: u.usage, retailPrice: u.retailPrice })),
    imageUrl: p.imageUrl,
  }));

  return (
    <InventoryClient
      products={productData}
      suppliers={suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        phone: s.phone,
        balance: round2(s.balance),
      }))}
      receiveId={receiveId}
      receiveQty={receiveQty}
      receiveUnit={receiveUnit}
      initialFilter={initialFilter}
      initialSearch={initialSearch}
      returnTo={returnTo}
    />
  );
}
