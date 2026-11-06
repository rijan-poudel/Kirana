/** Cash physically received for a sale. Older bills may predate payment rows. */
export function saleCashAmount(sale: {
  paidAmount: number;
  advanceApplied: number;
  payments: readonly { method: string; amount: number }[];
}): number {
  if (sale.payments.length === 0) return Math.max(0, sale.paidAmount - sale.advanceApplied);
  return sale.payments.reduce((cash, payment) => payment.method === "CASH" ? cash + payment.amount : cash, 0);
}
