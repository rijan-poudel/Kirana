"use server";

import { requireBillingOperator } from "@/lib/billing-operator";
import { writeAuditTx } from "@/lib/audit";
import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { saleCashAmount } from "@/lib/sale-cash";
import { round2 } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/lib/types";

export interface CashierShiftData {
  id: string;
  cashierName: string;
  openingFloat: number;
  expectedCash: number | null;
  countedCash: number | null;
  variance: number | null;
  notes: string | null;
  status: "OPEN" | "CLOSED";
  openedAt: string;
  closedAt: string | null;
}

export async function getCurrentShift(): Promise<ActionResult<CashierShiftData | null>> {
  try {
    const shift = await prisma.cashierShift.findFirst({
      where: { status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });

    if (!shift) return { ok: true, data: null };

    return {
      ok: true,
      data: {
        id: shift.id,
        cashierName: shift.cashierName,
        openingFloat: shift.openingFloat,
        expectedCash: shift.expectedCash,
        countedCash: shift.countedCash,
        variance: shift.variance,
        notes: shift.notes,
        status: shift.status as "OPEN" | "CLOSED",
        openedAt: shift.openedAt.toISOString(),
        closedAt: shift.closedAt ? shift.closedAt.toISOString() : null,
      },
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function getShiftContext() {
  try {
    const operator = await requireBillingOperator(prisma);
    return { operator, shift: await getCurrentShift() };
  } catch (error) {
    return { operator: null, shift: { ok: false as const, error: errorMessage(error) } };
  }
}

export async function openShift({
  cashierName,
  openingFloat,
}: {
  cashierName: string;
  openingFloat: number;
}): Promise<ActionResult<CashierShiftData>> {
  try {
    const flt = round2(openingFloat);
    if (!Number.isFinite(flt) || flt < 0) throw new Error("Enter a valid opening float.");

    const shift = await prisma.$transaction(async (tx) => {
      const name = await requireBillingOperator(tx) ?? cashierName.trim();
      if (!name) throw new Error("Enter the cashier's name.");
      const closed = await tx.cashierShift.updateMany({
        where: { status: "OPEN" },
        data: { status: "CLOSED", closedAt: new Date() },
      });
      if (closed.count > 0) throw new Error("Close the current shift before starting another.");

      return tx.cashierShift.create({
        data: { cashierName: name, openingFloat: flt, status: "OPEN" },
      });
    });

    revalidatePath("/", "layout");
    return {
      ok: true,
      data: {
        id: shift.id,
        cashierName: shift.cashierName,
        openingFloat: shift.openingFloat,
        expectedCash: null,
        countedCash: null,
        variance: null,
        notes: null,
        status: "OPEN",
        openedAt: shift.openedAt.toISOString(),
        closedAt: null,
      },
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function closeShift({
  shiftId,
  countedCash,
  notes,
}: {
  shiftId: string;
  countedCash: number;
  notes?: string;
}): Promise<ActionResult<{ shiftId: string; variance: number; expectedCash: number }>> {
  try {
    const counted = round2(countedCash);
    if (!Number.isFinite(counted) || counted < 0) throw new Error("Enter a valid counted cash amount.");

    const { variance, expectedCash } = await prisma.$transaction(async (tx) => {
      const operator = await requireBillingOperator(tx);
      const claimed = await tx.cashierShift.updateMany({
        where: { id: shiftId, status: "OPEN" },
        data: { status: "CLOSED", closedAt: new Date() },
      });
      if (!claimed.count) throw new Error("This shift is no longer open.");
      const shift = await tx.cashierShift.findUniqueOrThrow({ where: { id: shiftId } });

      // Calculate cash in drawer from transactions during this shift
      const transactions = await tx.transaction.findMany({
        where: {
          cancelledAt: null,
          OR: [
            { shiftId: shift.id },
            { createdAt: { gte: shift.openedAt }, shiftId: null },
          ],
        },
        include: { payments: true },
      });

      // Also deduct any CASH returns paid out during this shift
      const cashReturns = await tx.returnRecord.aggregate({
        _sum: { totalRefund: true },
        where: {
          refundMethod: "CASH",
          OR: [
            { cashShiftId: shift.id },
            { cashShiftRecorded: false, createdAt: { gte: shift.openedAt, lte: shift.closedAt! } },
          ],
        },
      });
      const supplierPayments = await tx.supplierPayment.aggregate({
        _sum: { amount: true },
        where: { createdAt: { gte: shift.openedAt } },
      });
      const returnCashOut = cashReturns._sum.totalRefund ?? 0;
      const supplierCashOut = supplierPayments._sum.amount ?? 0;

      let cashFromSales = 0;
      for (const t of transactions) {
        if (t.type === "RETAIL" || t.type === "WHOLESALE") {
          cashFromSales += saleCashAmount(t);
        } else if (t.type === "PAYMENT") {
          // Customer paying khata in cash
          cashFromSales += t.totalAmount;
        } else if (t.type === "PAYOUT") {
          // Cash paid back out for advance refund
          cashFromSales -= t.totalAmount;
        }
      }

      const expectedCash = round2(shift.openingFloat + cashFromSales - returnCashOut - supplierCashOut);
      const variance = round2(counted - expectedCash);

      await tx.cashierShift.update({
        where: { id: shiftId },
        data: {
          expectedCash,
          countedCash: counted,
          variance,
          notes: notes?.trim() || null,
        },
      });

      if (operator) await writeAuditTx(tx, "shift_closed", `Shift closed by ${operator}`, { shiftId, operator, variance });
      return { variance, expectedCash };
    });

    revalidatePath("/", "layout");
    return { ok: true, data: { shiftId, variance, expectedCash } };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
