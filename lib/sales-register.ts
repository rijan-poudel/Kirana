import type { Prisma } from "@prisma/client";
import { asciiDigits } from "./ascii-digits";
import prisma from "./prisma";

const PAGE_SIZE = 50;

export function readSalesRegister(createdAt: { gte: Date; lt: Date }, number: string, status: "all" | "active" | "cancelled", requestedPage?: string) {
  const period = { createdAt, type: { in: ["RETAIL", "WHOLESALE"] } };
  const where: Prisma.TransactionWhereInput = { ...period };
  if (status === "active") where.cancelledAt = null;
  if (status === "cancelled") where.cancelledAt = { not: null };
  if (number) {
    const term = number.trim().replace(/^#\s*/, "");
    const digits = asciiDigits(term);
    where.OR = [{ billNumber: { in: [term, digits] } }];
    if (/^[a-z0-9]{8}$/i.test(digits)) where.OR.push({ billNumber: null, id: { endsWith: digits.toLowerCase() } });
  }

  return prisma.$transaction(async tx => {
    const count = await tx.transaction.count({ where });
    const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
    const page = Math.min(pages, Math.max(1, Math.floor(Number(requestedPage) || 1)));
    const totals = async (cancelled: boolean) => tx.transaction.aggregate({
      where: { ...period, cancelledAt: cancelled ? { not: null } : null }, _count: true, _sum: { totalAmount: true },
    });
    const active = await totals(false);
    const cancelled = await totals(true);
    const bills = await tx.transaction.findMany({
      where, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE,
      include: { customer: { select: { name: true } } },
    });
    return { count, page, pages, active, cancelled, bills };
  });
}

type RegisterPeriod = { gte: Date; lt: Date };

const returnFields = {
  id: true, createdAt: true, totalRefund: true, refundMethod: true, reason: true,
  transaction: { select: { id: true, billNumber: true, createdAt: true } },
} as const;

export function listRegisterReturns(db: Prisma.TransactionClient, createdAt: RegisterPeriod, page?: number) {
  return db.returnRecord.findMany({
    where: { createdAt }, select: returnFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(page === undefined ? {} : { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
  });
}

export function readReturnRegister(createdAt: RegisterPeriod, requestedPage?: string) {
  return prisma.$transaction(async tx => {
    const totals = await tx.returnRecord.groupBy({
      by: ["refundMethod"], where: { createdAt }, _sum: { totalRefund: true }, _count: true,
      orderBy: { refundMethod: "asc" },
    });
    const count = totals.reduce((sum, row) => sum + row._count, 0);
    const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
    const page = Math.min(pages, Math.max(1, Math.floor(Number(requestedPage) || 1)));
    const rows = await listRegisterReturns(tx, createdAt, page);
    return { rows, totals, count, page, pages };
  });
}
