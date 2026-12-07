import prisma from "@/lib/prisma";
import ScanPageClient from "./scan-page-client";
import type { ScannerProduct } from "./scan-results";

export const dynamic = "force-dynamic";
export const metadata = { title: "Phone Barcode Scanner" };

export default async function ScanPage() {
  const products = await prisma.product.findMany({ where: { archivedAt: null },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      category: true,
      barcode: true,
      retailPrice: true,
      wholesalePrice: true,
      sellAs: true,
      stockQuantity: true,
      baseUnit: true,
      lowStockAt: true,
      units: {
        orderBy: { factor: "desc" },
        select: {
          id: true,
          name: true,
          factor: true,
          wholesaleOnly: true,
          wholesalePrice: true,
          usage: true,
          retailPrice: true,
        },
      },
    },
  });
  const productData: ScannerProduct[] = products.map((product) => ({
    ...product,
    sellAs: product.sellAs as ScannerProduct["sellAs"],
  }));
  return <ScanPageClient products={productData} />;
}
