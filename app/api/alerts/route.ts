import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { listBackups } from "@/lib/backup";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const in15Days = new Date();
    in15Days.setDate(in15Days.getDate() + 15);
    const now = new Date();

    const [lowStockCount, expiringCount, suppliersWithDue, customers] = await Promise.all([
      prisma.product.count({
        where: { stockQuantity: { lte: prisma.product.fields.lowStockAt } },
      }),
      prisma.product.count({
        where: {
          expiryDate: { not: null, lte: in15Days, gte: now },
        },
      }),
      prisma.supplier.count({
        where: { balance: { gt: 0 } },
      }),
      prisma.customer.findMany({
        where: { creditLimit: { not: null, gt: 0 } },
        select: { currentBalance: true, creditLimit: true },
      }),
    ]);

    const khataExceededCount = customers.filter(
      (c) => c.creditLimit && c.currentBalance >= c.creditLimit
    ).length;

    // Check backups
    const backups = listBackups();
    const newest = backups[0];
    let backupOverdue = true;
    let hoursSinceBackup: number | null = null;
    if (newest) {
      const ms = Date.now() - new Date(newest.createdAt).getTime();
      hoursSinceBackup = Math.round(ms / (1000 * 60 * 60));
      backupOverdue = hoursSinceBackup >= 24;
    }

    const totalAlerts =
      (lowStockCount > 0 ? 1 : 0) +
      (expiringCount > 0 ? 1 : 0) +
      (khataExceededCount > 0 ? 1 : 0) +
      (suppliersWithDue > 0 ? 1 : 0) +
      (backupOverdue ? 1 : 0);

    return NextResponse.json({
      ok: true,
      lowStockCount,
      expiringCount,
      overduePayablesCount: suppliersWithDue,
      khataExceededCount,
      backupOverdue,
      hoursSinceBackup,
      totalAlerts,
    });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Failed to load alerts" },
      { status: 500 }
    );
  }
}
