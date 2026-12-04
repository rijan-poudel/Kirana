import type { Prisma } from "@prisma/client";
import { LEGACY_SHOP_PROFILE } from "./shop-profile";
import type { ReceiptData, SplitPaymentMethod } from "./types";

export async function readReceipt(tx: Prisma.TransactionClient, id: string): Promise<ReceiptData> {
  const bill = await tx.transaction.findUniqueOrThrow({
    where: { id }, include: { customer: true, items: { include: { product: true } }, payments: true },
  });
  const settings = await tx.appSetting.findMany({ where: { key: { in: ["shopName", "shopAddress", "shopPan", "shopPhone"] } } });
  const shop = Object.fromEntries(settings.map(({ key, value }) => [key, value]));
  return {
    id, seller: { name: shop.shopName ?? LEGACY_SHOP_PROFILE.name, pan: shop.shopPan ?? "",
      address: shop.shopAddress ?? LEGACY_SHOP_PROFILE.address, phone: shop.shopPhone ?? "" },
    buyerPan: bill.customer?.pan ?? null, customerLabel: bill.customer?.name ?? null, buyerAddress: bill.customer?.address ?? null,
    billNumber: bill.billNumber, createdAt: bill.createdAt.toISOString(), type: bill.type,
    paymentStatus: bill.paymentStatus, totalAmount: bill.totalAmount, paidAmount: bill.paidAmount,
    advanceApplied: bill.advanceApplied, discountAmount: bill.discountAmount, discountNote: bill.discountNote,
    operatorName: bill.operatorName, isPanBill: bill.isPanBill, taxableAmount: bill.taxableAmount, vatAmount: bill.vatAmount,
    items: bill.items.map(i => ({ name: i.product.name, baseUnit: i.product.baseUnit, unitName: i.product.baseUnit,
      quantity: i.quantity, unitPrice: i.quantity ? i.subtotal / i.quantity : 0, subtotal: i.subtotal })),
    payments: bill.payments.map(p => ({ method: p.method as SplitPaymentMethod, amount: p.amount, reference: p.reference ?? undefined })),
  };
}

export async function snapshotReceipt(tx: Prisma.TransactionClient, id: string, details: Partial<Pick<ReceiptData, "items" | "customerLabel">> = {}) {
  const receipt = await readReceipt(tx, id);
  await tx.transaction.update({ where: { id, receiptSnapshot: null }, data: { receiptSnapshot: JSON.stringify({ ...receipt, ...details }) } });
}
