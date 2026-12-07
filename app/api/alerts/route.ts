import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { listBackups } from "@/lib/backup";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const in15Days = new Date();
    in15Days.setDate(in15Days.getDate() + 15);
    const now = new Date();

    const [lowStockCount, expiringCount, suppliersWithDue, suppliersPayableAgg, customers] = await Promise.all([
      prisma.product.count({
        where: { archivedAt: null, stockQuantity: { lte: prisma.product.fields.lowStockAt } },
      }),
      prisma.product.count({
        where: {
          archivedAt: null,
          expiryDate: { not: null, lte: in15Days, gte: now },
        },
      }),
      prisma.supplier.count({
        where: { balance: { gt: 0 } },
      }),
      prisma.supplier.aggregate({
        where: { balance: { gt: 0 } },
        _sum: { balance: true },
      }),
      prisma.customer.findMany({
        where: { creditLimit: { not: null, gt: 0 } },
        select: { currentBalance: true, creditLimit: true },
      }),
    ]);

    const khataExceededCount = customers.filter(
      (c) => c.creditLimit && c.currentBalance >= c.creditLimit
    ).length;

    // Check backups: 24h warning vs 7-day critical alert
    const backups = listBackups();
    const newest = backups[0];
    let backupOverdue = true;
    let backupCritical7Days = false;
    let hoursSinceBackup: number | null = null;
    let daysSinceBackup: number | null = null;
    if (newest) {
      const ms = Date.now() - new Date(newest.createdAt).getTime();
      hoursSinceBackup = Math.round(ms / (1000 * 60 * 60));
      daysSinceBackup = Math.floor(hoursSinceBackup / 24);
      backupOverdue = hoursSinceBackup >= 24;
      backupCritical7Days = hoursSinceBackup >= 168; // 7 days = 168 hours
    } else {
      backupCritical7Days = true;
      backupOverdue = true;
    }

    const overduePayablesAmount = Math.round(((suppliersPayableAgg._sum.balance ?? 0) + Number.EPSILON) * 100) / 100;

    const totalAlerts =
      (lowStockCount > 0 ? 1 : 0) +
      (expiringCount > 0 ? 1 : 0) +
      (khataExceededCount > 0 ? 1 : 0) +
      (suppliersWithDue > 0 ? 1 : 0) +
      (backupCritical7Days ? 1 : backupOverdue ? 1 : 0);

    return NextResponse.json({
      ok: true,
      lowStockCount,
      expiringCount,
      overduePayablesCount: suppliersWithDue,
      overduePayablesAmount,
      khataExceededCount,
      backupOverdue,
      backupCritical7Days,
      hoursSinceBackup,
      daysSinceBackup,
      totalAlerts,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error)?.message || "Failed to load alerts" },
      { status: 500 }
    );
  }
}
