"use server";

import prisma from "@/lib/prisma";
import { writeAuditTx } from "@/lib/audit";
import { requireBillingOperator } from "@/lib/billing-operator";
import { readReceipt } from "@/lib/saved-receipt";
import type { ActionResult, ReceiptData } from "@/lib/types";

export type ReceiptPrintJob = { receipt: ReceiptData; label: string; showPaymentQr: boolean };

export async function prepareReceiptPrint(id: string): Promise<ActionResult<ReceiptPrintJob>> {
  try {
    const data = await prisma.$transaction(async tx => {
      const operator = await requireBillingOperator(tx);
      const shift = await tx.cashierShift.findFirst({ where: { status: "OPEN" }, select: { cashierName: true } });
      const row = await tx.transaction.update({ where: { id }, data: { printCount: { increment: 1 }, lastPrintAt: new Date(), printOperatorVerified: operator !== null, lastPrintedBy: operator ?? shift?.cashierName ?? null } });
      const receipt: ReceiptData = row.receiptSnapshot ? JSON.parse(row.receiptSnapshot) : await readReceipt(tx, id);
      const label = row.receiptSnapshot && row.printCount === 1 ? "Original · सक्कल"
        : `Copy of Original · प्रतिलिपि ${row.receiptSnapshot ? row.printCount - 1 : row.printCount}`;
      await writeAuditTx(tx, "receipt_print", `Print request ${row.printCount} for #${row.billNumber ?? id}`,
        { transactionId: id, number: row.printCount, operator, shiftCashier: shift?.cashierName ?? null, cancelled: Boolean(row.cancelledAt) });
      const showPaymentQr = !!row.receiptSnapshot && row.printCount === 1 && !row.cancelledAt &&
        (row.type === "RETAIL" || row.type === "WHOLESALE") && receipt.totalAmount > receipt.paidAmount;
      return { receipt, showPaymentQr, label: row.cancelledAt ? `CANCELLED · रद्द · ${row.cancelReason ?? ""} · ${label}` : label };
    });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Sign in under")) return { ok: false, error: error.message };
    return { ok: false, error: "Could not register the print request. Please try again." };
  }
}
