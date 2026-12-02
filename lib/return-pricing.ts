import { round2 } from "./format";

type ReturnLine = { productId: string; quantity: number; subtotal: number };
type PricedBill = {
  totalAmount: number;
  discountAmount: number;
  items: ReturnLine[];
  returns: { items: ReturnLine[] }[];
};

/** Use the recorded sale and refunds. Allocate discount rounding once per product. */
export function remainingReturnPrices(bill: PricedBill) {
  const sold = new Map<string, { quantity: number; grossPaisa: number }>();
  for (const item of bill.items) {
    const entry = sold.get(item.productId) ?? { quantity: 0, grossPaisa: 0 };
    entry.quantity += item.quantity;
    entry.grossPaisa += Math.round(item.subtotal * 100);
    sold.set(item.productId, entry);
  }

  const net = Math.round(bill.totalAmount * 100);
  const gross = net + Math.round(bill.discountAmount * 100);
  const remaining = new Map<string, { quantity: number; paisa: number }>();
  let cumulativeGross = 0;
  let allocated = 0;
  // Stable order ensures a one-paisa remainder always belongs to the same product.
  for (const id of [...sold.keys()].sort()) {
    const product = sold.get(id)!;
    cumulativeGross += product.grossPaisa;
    const cumulativeNet = gross > 0 ? Math.round(cumulativeGross * (net / gross)) : 0;
    remaining.set(id, { quantity: product.quantity, paisa: cumulativeNet - allocated });
    allocated = cumulativeNet;
  }
  for (const record of bill.returns) {
    for (const item of record.items) {
      const entry = remaining.get(item.productId);
      if (entry) {
        entry.quantity = round2(entry.quantity - item.quantity);
        entry.paisa -= Math.round(item.subtotal * 100);
      }
    }
  }
  return remaining;
}

export function remainingUnitPrice(entry: { quantity: number; paisa: number }) {
  return entry.quantity > 0 ? Math.max(0, entry.paisa) / 100 / entry.quantity : 0;
}
