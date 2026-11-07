import prisma from "@/lib/prisma";
import { billPhotoStats } from "@/lib/bill-photos";
import type { BillData } from "@/lib/types";
import BillsClient from "./bills-client";

export const dynamic = "force-dynamic";

export const metadata = { title: "Bills" };

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ bill?: string }> }) {
  const { bill: initialBill } = await searchParams;
  const bills = await prisma.purchaseBill.findMany({ orderBy: { createdAt: "desc" },
    include: { stockMoves: { include: { product: { select: { name: true, baseUnit: true } } } } },
  });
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
      bills={data}
      vendors={vendors}
      photoStats={billPhotoStats()}
    />
  );
}
