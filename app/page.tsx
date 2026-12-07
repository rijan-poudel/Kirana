import prisma from "@/lib/prisma";
import CounterClient from "./counter-client";
import type { CustomerOption, ProductCardData } from "@/lib/types";
import { getPaymentQrDataUrl, getReceiptLogoUrl, getReceiptWidthMm } from "@/actions/payment-qr-actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Sales" };

export default async function CounterPage() {
  const [products, customers, topSellers, paymentQrDataUrl, receiptWidthMm, receiptLogoUrl] = await Promise.all([
    prisma.product.findMany({ where: { archivedAt: null },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      include: { units: { orderBy: { factor: "desc" } }, supplier: { select: { name: true } } },
    }),
    prisma.customer.findMany({ orderBy: [{ currentBalance: "desc" }, { name: "asc" }] }),
    prisma.transactionItem.groupBy({
      by: ["productId"],
      where: {
        transaction: {
          cancelledAt: null, type: { in: ["RETAIL", "WHOLESALE"] },
          createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        },
      },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: 8,
    }),
    // The shop's payment QR, pre-rendered for receipt printing.
    getPaymentQrDataUrl(),
    getReceiptWidthMm(),
    getReceiptLogoUrl(),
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
    manufacturingDate: p.manufacturingDate?.toISOString() ?? null,
    expiryDate: p.expiryDate?.toISOString() ?? null,
    units: p.units.map((u) => ({ id: u.id, name: u.name, factor: u.factor, wholesaleOnly: u.wholesaleOnly, wholesalePrice: u.wholesalePrice, usage: u.usage, retailPrice: u.retailPrice })),
    imageUrl: p.imageUrl,
  }));

  const customerData: CustomerOption[] = customers.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    address: c.address,
    currentBalance: c.currentBalance,
    creditLimit: c.creditLimit,
    isFavorite: c.isFavorite,
  }));

  const quickIds = topSellers.map((t) => t.productId);

  return (
    <CounterClient
      products={productData}
      customers={customerData}
      quickIds={quickIds}
      paymentQrDataUrl={paymentQrDataUrl}
      receiptWidthMm={receiptWidthMm}
      receiptLogoUrl={receiptLogoUrl}
    />
  );
}
