import prisma from "@/lib/prisma";
import StockMovementForm from "./stock-movement-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stock movement" };

export default async function StockMovementPage({ searchParams }: { searchParams: Promise<{ kind?: string; product?: string }> }) {
  const params = await searchParams;
  const products = await prisma.product.findMany({ where: { archivedAt: null },
    select: { id: true, name: true, barcode: true, baseUnit: true, stockQuantity: true, units: { select: { name: true, factor: true } } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return <StockMovementForm products={products} initialKind={params.kind === "out" ? "STOCK_OUT" : "STOCK_IN"} initialProduct={products.some(p => p.id === params.product) ? params.product : undefined}/>;
}
