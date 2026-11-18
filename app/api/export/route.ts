import type { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { saleCost } from "@/lib/sale-cost";
import { receiptLabel } from "@/lib/bill-number";
import { MONEY_IN_TYPE, MONEY_OUT_TYPE, isMoneyOut } from "@/lib/transaction-types";
import { formatQuantity, round2 } from "@/lib/format";
import { startOfDay } from "@/lib/utils";
import { getPinStatus } from "@/lib/pin";

export const dynamic = "force-dynamic";

/**
 * CSV export of the report data for any day or range — the accountant/tax
 * download behind the "Download CSV" button on Reports.
 *
 *   /api/export?from=2026-09-01&to=2026-09-30            → transaction rows
 *   /api/export?from=…&to=…&kind=products                 → what-sold rows
 *
 * Open on the shop's LAN like the rest of the app — but when the owner PIN is
 * set, the export is part of the locked books and demands the unlock cookie.
 */

function parseDateKey(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return startOfDay(value);
}

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  // Guard spreadsheet formula injection: a leading = + - @ tab would execute
  // as a formula when the accountant opens the file. Prefix with a quote.
  const guarded = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  // Quote anything with a comma, quote or newline; double the quotes inside.
  return /[",\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export async function GET(request: NextRequest) {
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) {
    return new Response("The books are locked — unlock Reports with the owner PIN first.", { status: 403 });
  }
  const params = request.nextUrl.searchParams;
  const kind = params.get("kind");

  if (kind === "khata") {
    const customers = await prisma.customer.findMany({
      orderBy: { currentBalance: "desc" },
      include: {
        _count: { select: { transactions: true } },
      },
    });

    const rows: string[] = [
      [
        "Customer Name",
        "Phone",
        "Ward/Address",
        "Balance Due (Rs.)",
        "Status",
        "Credit Limit (Rs.)",
        "Regular Customer",
        "Total Bills",
        "Last Updated",
      ].join(","),
    ];

    for (const c of customers) {
      const status = c.currentBalance > 0.01 ? "UDHARO" : c.currentBalance < -0.01 ? "ADVANCE" : "SETTLED";
      rows.push(
        [
          csvCell(c.name),
          csvCell(c.phone ?? ""),
          csvCell(c.address),
          csvCell(round2(c.currentBalance)),
          csvCell(status),
          csvCell(c.creditLimit != null ? round2(c.creditLimit) : "None"),
          csvCell(c.isFavorite ? "Yes" : "No"),
          csvCell(c._count.transactions),
          csvCell(c.updatedAt.toISOString().slice(0, 10)),
        ].join(",")
      );
    }

    const csvContent = "\uFEFF" + rows.join("\r\n");
    return new Response(csvContent, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="milan-khata-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const from = parseDateKey(params.get("from"));
  const to = parseDateKey(params.get("to"));
  if (!from || !to) {
    return new Response("from and to must be YYYY-MM-DD dates", { status: 400 });
  }
  const rangeEnd = new Date(to);
  rangeEnd.setDate(rangeEnd.getDate() + 1);

  const reportKind = kind === "products" ? "products" : "transactions";
  const rows: string[] = [];

  if (reportKind === "transactions") {
    const [sales, payments] = await Promise.all([
      prisma.transaction.findMany({
        where: { createdAt: { gte: from, lt: rangeEnd }, type: { in: ["RETAIL", "WHOLESALE"] } },
        orderBy: { createdAt: "asc" },
        include: {
          customer: { select: { name: true } },
          items: { include: { product: { select: { name: true, baseUnit: true, costPrice: true } } } },
        },
      }),
      prisma.transaction.findMany({
        where: { createdAt: { gte: from, lt: rangeEnd }, type: { in: [MONEY_IN_TYPE, MONEY_OUT_TYPE] } },
        orderBy: { createdAt: "asc" },
        include: { customer: { select: { name: true } } },
      }),
    ]);

    rows.push(
      [
        "Date",
        "Time",
        "Receipt #",
        "Type",
        "PAN Bill",
        "Customer",
        "Items",
        "Gross total",
        "Discount",
        "Discount note",
        "Taxable amount",
        "13% VAT",
        "Net total",
        "Paid",
        "Due",
        "Status",
        "Operator",
        "Cost of goods",
        "Gross profit",
      ].join(","),
    );
    for (const t of sales) {
      const itemsText = t.items
        .map((i) => `${formatQuantity(i.quantity)} ${i.product.name}${i.unitName ? ` (${i.unitName})` : ""}`)
        .join("; ");
      const cost = saleCost(t);
      const gross = round2(t.totalAmount + t.discountAmount);
      const taxable = t.taxableAmount ?? (t.isPanBill ? round2(t.totalAmount / 1.13) : 0);
      const vat = t.vatAmount ?? (t.isPanBill ? round2(t.totalAmount - taxable) : 0);
      const date = t.createdAt;
      rows.push(
        [
          `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
          `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`,
          `#${receiptLabel(t.billNumber, t.id)}`,
          "SALE",
          t.isPanBill ? "YES" : "NO",
          t.customer?.name ?? "Cash walk-in",
          itemsText,
          gross.toFixed(2),
          t.discountAmount.toFixed(2),
          t.discountNote ?? "",
          taxable.toFixed(2),
          vat.toFixed(2),
          t.totalAmount.toFixed(2),
          round2(t.paidAmount - t.advanceApplied).toFixed(2),
          // An overpay parks the extra as advance (paidAmount runs past the
          // total); the owed figure can never be negative — the change is in
          // the drawer, not on the khata. Also keeps the leading-'-' injection
          // guard from turning the cell into spreadsheet text.
          Math.max(round2(t.totalAmount - t.paidAmount), 0).toFixed(2),
          t.paymentStatus,
          t.operatorName ?? "",
          cost === null ? null : round2(cost),
          cost === null ? null : round2(t.totalAmount - cost),
        ]
          .map(csvCell)
          .join(","),
      );
    }
    for (const p of payments) {
      const date = p.createdAt;
      rows.push(
        [
          `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
          `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`,
          `#${receiptLabel(p.billNumber, p.id)}`,
          p.type,
          "NO",
          p.customer?.name ?? "",
          isMoneyOut(p.type) ? "Advance refunded to customer" : "Khata settlement",
          "",
          "",
          "",
          "0.00",
          "0.00",
          p.totalAmount.toFixed(2),
          p.totalAmount.toFixed(2),
          "0.00",
          "PAID",
          p.operatorName ?? "",
          null,
          null,
        ]
          .map(csvCell)
          .join(","),
      );
    }
  } else {
    // What-sold export: per-product totals for the range.
    const sales = await prisma.transaction.findMany({
      where: { createdAt: { gte: from, lt: rangeEnd }, type: { in: ["RETAIL", "WHOLESALE"] } },
      include: { items: { include: { product: { select: { name: true, category: true, costPrice: true } } } } },
    });
    const byProduct = new Map<string, { name: string; category: string; qty: number; revenue: number; cogs: number }>();
    for (const t of sales) {
      for (const item of t.items) {
        const row = byProduct.get(item.productId) ?? {
          name: item.product.name,
          category: item.product.category || "General",
          qty: 0,
          revenue: 0,
          cogs: 0,
        };
        row.qty = round2(row.qty + item.quantity);
        row.revenue = round2(row.revenue + item.subtotal);
        row.cogs = round2(row.cogs + item.quantity * (item.costAtSale ?? item.product.costPrice));
        byProduct.set(item.productId, row);
      }
    }
    rows.push(["Product", "Category", "Qty sold", "Revenue", "Cost of goods", "Gross profit"].join(","));
    for (const row of [...byProduct.values()].sort((a, b) => b.revenue - a.revenue)) {
      rows.push(
        [
          row.name,
          row.category,
          formatQuantity(row.qty),
          row.revenue.toFixed(2),
          row.cogs.toFixed(2),
          round2(row.revenue - row.cogs).toFixed(2),
        ]
          .map(csvCell)
          .join(","),
      );
    }
  }

  // BOM first so Excel opens the UTF-8 accents/barcodes correctly.
  const body = "\ufeff" + rows.join("\r\n") + "\r\n";
  const filename = `milan-reports-${kind}-${params.get("from")}-to-${params.get("to")}.csv`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      // Locked-books data must not linger in browser/proxy caches on shared
      // hardware, same as the backup download.
      "Cache-Control": "no-store",
    },
  });
}
