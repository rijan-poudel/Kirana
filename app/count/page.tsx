import { sellingPricePerStockUnit, sellingPrice, purchasingUnits, requiresWholeQuantity } from "@/lib/selling-units";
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
  const products = await prisma.product.findMany({ where: { archivedAt: null },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      category: true,
      barcode: true,
      baseUnit: true,
      stockQuantity: true,
      retailPrice: true,
      wholesalePrice: true,
      units: true,
    },
  });

  return (
    <CountClient
      products={products.map((p) => {
        const pack = purchasingUnits(p).find((unit) => unit.factor > 1 && requiresWholeQuantity(unit.name));
        return {
        id: p.id,
        name: p.name,
        category: p.category,
        barcode: p.barcode,
        baseUnit: p.baseUnit,
        expected: p.stockQuantity,
        sellingPricePerUnit: sellingPricePerStockUnit(p),
        scanQuantity: sellingPrice(p)?.factor ?? 1,
        scanUnit: sellingPrice(p)?.unit ?? p.baseUnit,
        countPack: pack ? { name: pack.name, factor: pack.factor } : undefined,
        };
      })}
    />
  );
}
