"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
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

export async function openShift({
  cashierName,
  openingFloat,
}: {
  cashierName: string;
  openingFloat: number;
}): Promise<ActionResult<CashierShiftData>> {
  try {
    const name = cashierName.trim();
    if (!name) throw new Error("Enter the cashier's name.");
    const flt = round2(Number(openingFloat) || 0);
    if (flt < 0) throw new Error("Opening float cannot be negative.");

    // Close any previous hanging open shift automatically
    await prisma.cashierShift.updateMany({
      where: { status: "OPEN" },
      data: { status: "CLOSED", closedAt: new Date() },
    });

    const shift = await prisma.cashierShift.create({
      data: {
        cashierName: name,
        openingFloat: flt,
        status: "OPEN",
      },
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
    const shift = await prisma.cashierShift.findUnique({
      where: { id: shiftId },
    });
    if (!shift) throw new Error("Shift not found.");
    if (shift.status === "CLOSED") throw new Error("Shift is already closed.");

    const counted = round2(Number(countedCash) || 0);
    if (counted < 0) throw new Error("Counted cash cannot be negative.");

    // Calculate cash in drawer from transactions during this shift
    const transactions = await prisma.transaction.findMany({
      where: {
        OR: [
          { shiftId: shift.id },
          { createdAt: { gte: shift.openedAt }, shiftId: null },
        ],
      },
      include: { payments: true },
    });

    // Also deduct any CASH returns paid out during this shift
    const cashReturns = await prisma.returnRecord.findMany({
      where: {
        createdAt: { gte: shift.openedAt },
        refundMethod: "CASH",
      },
    });
    const returnCashOut = cashReturns.reduce((sum, r) => sum + r.totalRefund, 0);

    let cashFromSales = 0;
    for (const t of transactions) {
      if (t.type === "RETAIL" || t.type === "WHOLESALE") {
        if (t.payments && t.payments.length > 0) {
          for (const p of t.payments) {
            if (p.method === "CASH") cashFromSales += p.amount;
          }
        } else {
          // If no payments breakdown, paidAmount less advance is cash
          cashFromSales += Math.max(0, t.paidAmount - t.advanceApplied);
        }
      } else if (t.type === "PAYMENT") {
        // Customer paying khata in cash
        cashFromSales += t.totalAmount;
      } else if (t.type === "PAYOUT") {
        // Cash paid back out for advance refund
        cashFromSales -= t.totalAmount;
      }
    }

    const expectedCash = round2(shift.openingFloat + cashFromSales - returnCashOut);
    const variance = round2(counted - expectedCash);

    await prisma.cashierShift.update({
      where: { id: shiftId },
      data: {
        status: "CLOSED",
        closedAt: new Date(),
        expectedCash,
        countedCash: counted,
        variance,
        notes: notes?.trim() || null,
      },
    });

    revalidatePath("/", "layout");
    return { ok: true, data: { shiftId, variance, expectedCash } };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
