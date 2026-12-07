import prisma from "@/lib/prisma";
import { billPhotoStats } from "@/lib/bill-photos";
import type { BillData, ProductCardData } from "@/lib/types";
import BillsClient from "./bills-client";

export const dynamic = "force-dynamic";

export const metadata = { title: "Bills" };

export default async function BillsPage({ searchParams }: {
  searchParams: Promise<{ bill?: string; record?: string; order?: string; product?: string; qty?: string; unit?: string; from?: string }>;
}) {
  const params = await searchParams;
  const initialBill = params.bill;
  const recording = params.record === "1";
  const [bills, products, suppliers, order] = await Promise.all([
    prisma.purchaseBill.findMany({ orderBy: { createdAt: "desc" },
      include: { stockMoves: { include: { product: { select: { name: true, baseUnit: true } } } } },
    }),
    recording ? prisma.product.findMany({ where: { archivedAt: null },
      orderBy: { name: "asc" }, include: { units: { orderBy: { factor: "desc" } } },
    }) : [],
    recording ? prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, phone: true, balance: true } }) : [],
    recording && params.order ? prisma.supplierOrder.findUnique({ where: { id: params.order }, include: { lines: true } }) : null,
  ]);
  const receiptProducts: ProductCardData[] = products.map((product) => ({
    ...product,
    archivedAt: product.archivedAt?.toISOString() ?? null,
    sellAs: product.sellAs as ProductCardData["sellAs"],
    manufacturingDate: product.manufacturingDate?.toISOString() ?? null,
    expiryDate: product.expiryDate?.toISOString() ?? null,
  }));
  const vendors = [...new Set(bills.map((bill) => bill.vendorName))].sort();

  const data: BillData[] = bills.map((bill) => ({
    id: bill.id,
    vendorName: bill.vendorName,
    vendorPan: bill.vendorPan,
    billNumber: bill.billNumber,
    vendorBillNo: bill.vendorBillNo,
    billDateBs: bill.billDateBs,
    billDateAd: bill.billDateAd ? bill.billDateAd.toISOString() : null,
    fiscalYear: bill.fiscalYear,
    taxableAmount: bill.taxableAmount,
    vatAmount: bill.vatAmount,
    totalAmount: bill.totalAmount,
    isVatBill: bill.isVatBill,
    source: bill.source,
    rawPayload: bill.rawPayload,
    hasPhoto: bill.photoPath !== null,
    note: bill.note,
    stockItems: bill.stockMoves.map((move) => ({
      id: move.id, name: move.product.name, quantity: move.quantity ?? move.delta,
      unit: move.unitName ?? move.product.baseUnit, cost: move.costTotal,
    })),
    createdAt: bill.createdAt.toISOString(),
  }));

  return (
    <BillsClient
      key={initialBill ?? ""}
      initialBill={typeof initialBill === "string" ? initialBill : null}
      receipt={recording && (!params.order || order?.status === "OPEN") ? {
        products: receiptProducts, suppliers,
        initialProduct: receiptProducts.find((product) => product.id === params.product),
        initialQuantity: params.qty ? Number(params.qty) : undefined,
        initialUnit: params.unit,
        returnHref: order ? "/reorder/orders" : params.from === "reorder" ? "/reorder" : "/bills",
        order: order ? {
          id: order.id, supplierId: order.supplierId, lines: order.lines.map((line) => ({
            productId: line.productId, remaining: line.quantity - line.receivedQuantity,
            unitName: line.unitName, unitFactor: line.unitFactor,
          })),
        } : undefined,
      } : undefined}
      unavailableOrder={recording && Boolean(params.order) && order?.status !== "OPEN"}
      bills={data}
      vendors={vendors}
      photoStats={billPhotoStats()}
    />
  );
}
