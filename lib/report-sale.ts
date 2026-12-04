import { formatQuantity } from "./format";
import type { ReceiptData } from "./types";

export function describeReportSale(sale: {
  receiptSnapshot: string | null;
  customer: { name: string } | null;
  items: { quantity: number; product: { name: string; baseUnit: string } }[];
}) {
  const savedReceipt: ReceiptData | undefined = sale.receiptSnapshot ? JSON.parse(sale.receiptSnapshot) : undefined;
  const lines = savedReceipt?.items ?? sale.items.map(item => ({
    name: item.product.name, quantity: item.quantity, unitName: item.product.baseUnit,
  }));
  const itemSummary = lines.map(line =>
    `${formatQuantity(line.quantity)} ${line.name}${line.unitName ? ` (${line.unitName})` : ""}`
  ).join("; ");
  const customerName = savedReceipt ? savedReceipt.customerLabel : sale.customer?.name ?? null;
  return { savedReceipt, customerName, itemSummary };
}
