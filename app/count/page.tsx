import prisma from "@/lib/prisma";
import CountClient from "./count-client";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stock Count" };

/**
 * The walk-around count sheet.
 *
 * Every product is listed with what the system thinks is on the shelf, so the
 * shopkeeper only has to type what is physically there — the variance is worked
 * out on save. Ordered by category then name so the list follows the shelf
 * order they already walk.
 */
export default async function CountPage() {
  const products = await prisma.product.findMany({
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      category: true,
      barcode: true,
      baseUnit: true,
      stockQuantity: true,
      retailPrice: true,
    },
  });

  return (
    <CountClient
      products={products.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        barcode: p.barcode,
        baseUnit: p.baseUnit,
        expected: p.stockQuantity,
        retailPrice: p.retailPrice,
      }))}
    />
  );
}
