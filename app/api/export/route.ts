import type { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { listRegisterReturns } from "@/lib/sales-register";
import { describeReportSale } from "@/lib/report-sale";
import { saleCost } from "@/lib/sale-cost";
import { receiptLabel } from "@/lib/bill-number";
import { MONEY_IN_TYPE, MONEY_OUT_TYPE, SALE_TYPES, isMoneyOut } from "@/lib/transaction-types";
import { formatQuantity, round2 } from "@/lib/format";
import type { ReceiptData } from "@/lib/types";
import { nepalDateKey, nepalDateRange, nepalTime } from "@/lib/nepal-billing-date";
import { stockHistoryFilter } from "@/lib/stock-history";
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

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  // Guard spreadsheet formula injection: a leading = + - @ tab would execute
  // as a formula when the accountant opens the file. Prefix with a quote.
  const guarded = typeof value === "string" && /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? `'${text}` : text;
  // Quote anything with a comma, quote or newline; double the quotes inside.
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export async function GET(request: NextRequest) {
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) {
    return new Response("The books are locked — unlock Reports with the owner PIN first.", { status: 403 });
  }
  const params = request.nextUrl.searchParams;
  const kind = params.get("kind");

  if (kind === "stock-history") {
    const filter = stockHistoryFilter(Object.fromEntries(params));
    if (!filter.valid) return new Response("Choose a valid Nepal date range.", { status: 400 });
    const rows = await prisma.stockMove.findMany({
      where: filter.where, take: 10001,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: { product: { select: { name: true, baseUnit: true, barcode: true } } },
    });
    if (rows.length > 10000) return new Response("More than 10,000 movements match. Choose a smaller date range and export again.", { status: 413 });
    const csv = ["Movement ID,Date (Nepal),Time (Nepal),Product ID,Product,Barcode,Base unit,Stock change,Entered quantity,Entered unit,Reason,Note,Reference type,Reference ID",
      ...rows.map(row => [row.id, nepalDateKey(row.createdAt), nepalTime(row.createdAt), row.productId,
        row.product.name, row.product.barcode, row.product.baseUnit, row.delta, row.quantity, row.unitName,
        row.reason, row.note, row.refType, row.refId].map(csvCell).join(","))];
    return new Response("\ufeff" + csv.join("\r\n"), { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="stock-history-${nepalDateKey(new Date())}.csv"`,
    } });
  }

  if (kind === "khata") {
    const customers = await prisma.customer.findMany({
      orderBy: [{ currentBalance: "desc" }, { name: "asc" }, { id: "asc" }],
      include: {
        _count: { select: { transactions: { where: { type: { in: [...SALE_TYPES] } } } } },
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
          csvCell(nepalDateKey(c.updatedAt)),
        ].join(",")
      );
    }

    const csvContent = "\uFEFF" + rows.join("\r\n");
    return new Response(csvContent, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="milan-khata-${nepalDateKey(new Date())}.csv"`,
      },
    });
  }

  if (kind === "sales-returns") {
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    const range = nepalDateRange(from, to);
    if (!range) return new Response("Choose a valid Nepal date range.", { status: 400 });
    const returns = await listRegisterReturns(prisma, range);
    const rows = ["Return ID,Return date (Nepal),Original bill,Sale date (Nepal),Transaction ID,Refund method,Refund amount,Reason"];
    for (const row of returns) {
      const sale = row.transaction;
      rows.push([row.id, nepalDateKey(row.createdAt), sale && receiptLabel(sale.billNumber, sale.id),
        sale && nepalDateKey(sale.createdAt), sale?.id ?? null, row.refundMethod, row.totalRefund, row.reason].map(csvCell).join(","));
    }
    return new Response("\ufeff" + rows.join("\r\n"), { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="sales-returns-${from}-to-${to}.csv"`,
    } });
  }

  if (kind === "pan-register") {
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    const createdAt = nepalDateRange(from, to);
    if (!createdAt) return new Response("Choose a valid Nepal date range.", { status: 400 });
    const sales = await prisma.transaction.findMany({
      where: { type: { in: [...SALE_TYPES] }, createdAt },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { payments: true, customer: { select: { name: true } } },
    });
    const columns = ["Fiscal year", "Bill number", "Sale date (Nepal)", "Seller PAN", "Buyer", "Buyer PAN", "Gross",
      "Discount", "Taxable amount", "VAT", "Total", "IRD sync", "Print requested", "Active", "Latest print request (UTC)",
      "Entered by", "Latest print operator / legacy shift cashier", "Real time submission", "Payment method", "VAT refund",
      "Transaction ID", "Print requests", "Entered by signed-in operator", "Printed by signed-in operator", "Cancelled (UTC)", "Cancelled by", "Cancellation reason"];
    const records: (string | number | null)[][] = [];
    for (const bill of sales) {
      const saved: ReceiptData | null = bill.receiptSnapshot ? JSON.parse(bill.receiptSnapshot) : null;
      records.push([
        bill.billNumber?.match(/^(\d{4}\/\d{2})-/)?.[1] ?? "", receiptLabel(bill.billNumber, bill.id),
        nepalDateKey(bill.createdAt), saved?.seller?.pan ?? "", (saved ? saved.customerLabel : bill.customer?.name) ?? "Walk-in",
        saved?.buyerPan ?? "", round2(bill.totalAmount + bill.discountAmount), bill.discountAmount, bill.taxableAmount,
        bill.vatAmount, bill.totalAmount, saved ? "Not submitted" : "Unknown", bill.printCount ? "Yes" : saved ? "No" : "Unknown",
        bill.cancelledAt ? "No" : "Yes", bill.lastPrintAt?.toISOString() ?? "", bill.operatorName,
        bill.lastPrintedBy, saved ? "No" : "Unknown", bill.payments.map(p => p.method).join(" + "), saved ? 0 : "",
        bill.id, bill.printCount, bill.operatorVerified ? "Yes" : "Unverified", bill.printOperatorVerified ? "Yes" : "Unverified", bill.cancelledAt?.toISOString() ?? "", bill.cancelledBy, bill.cancelReason,
      ]);
    }
    const format = params.get("format");
    if (format === "xml" || format === "print") {
      const escape = (value: string | number | null) => String(value ?? "").replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
      if (format === "xml") {
        const bills = records.map(row => "<bill>" + row.map((v, i) =>
          `<field name="${escape(columns[i])}">${escape(v)}</field>`).join("") + "</bill>");
        return new Response(`<?xml version="1.0" encoding="UTF-8"?><sales_register from="${from}" to="${to}">${bills.join("")}</sales_register>`,
          { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store",
            "Content-Disposition": `attachment; filename="pan-sales-register-${from}-to-${to}.xml"` } });
      }
      const bills = records.map(row => `<section><h2>Bill ${escape(row[1])}</h2><dl>${columns.map((c, i) =>
        `<div><dt>${escape(c)}</dt><dd>${escape(row[i]) || "—"}</dd></div>`).join("")}</dl></section>`);
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>PAN sales register</title>
        <style>body{font:14px system-ui;margin:2rem}section{break-inside:avoid;border-top:1px solid;padding-top:1em}
        dl{display:grid;grid-template-columns:repeat(3,1fr);gap:.5em}dt{font-size:.8em}dd{margin:0;overflow-wrap:anywhere}
        @media print{body{margin:0}p.help{display:none}}</style><h1>PAN sales register</h1><p>${from} – ${to} · Nepal · ${records.length} records</p>
        <p class="help">Use your browser’s Print command to print or save as PDF.</p>${bills.join("")}</html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } });
    }
    const rows = [columns.join(","), ...records.map(row => row.map(csvCell).join(","))];
    return new Response("\ufeff" + rows.join("\r\n"), { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="pan-sales-register-${from}-to-${to}.csv"`,
    } });
  }

  const createdAt = nepalDateRange(params.get("from") ?? "", params.get("to") ?? "");
  if (!createdAt) return new Response("Choose a valid Nepal date range.", { status: 400 });

  const reportKind = kind === "products" ? "products" : "transactions";
  const rows: string[] = [];

  if (reportKind === "transactions") {
    const [sales, payments] = await Promise.all([
      prisma.transaction.findMany({
        where: { createdAt, cancelledAt: null, type: { in: [...SALE_TYPES] } },
        orderBy: { createdAt: "asc" },
        include: {
          customer: { select: { name: true } },
          items: { include: { product: { select: { name: true, baseUnit: true, costPrice: true } } } },
        },
      }),
      prisma.transaction.findMany({
        where: { createdAt, cancelledAt: null, type: { in: [MONEY_IN_TYPE, MONEY_OUT_TYPE] } },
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
        "Legacy VAT invoice",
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
      const { customerName, itemSummary } = describeReportSale(t);
      const cost = saleCost(t);
      const gross = round2(t.totalAmount + t.discountAmount);
      const taxable = t.taxableAmount;
      const vat = t.vatAmount;
      const date = t.createdAt;
      rows.push(
        [
          nepalDateKey(date),
          nepalTime(date),
          `#${receiptLabel(t.billNumber, t.id)}`,
          "SALE",
          t.isPanBill ? "YES" : "NO",
          customerName ?? "Cash walk-in",
          itemSummary,
          gross.toFixed(2),
          t.discountAmount.toFixed(2),
          t.discountNote ?? "",
          taxable?.toFixed(2) ?? "",
          vat?.toFixed(2) ?? "",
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
          nepalDateKey(date),
          nepalTime(date),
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
    const items = await prisma.transactionItem.findMany({
      where: { transaction: { createdAt, cancelledAt: null, type: { in: [...SALE_TYPES] } } },
      select: { productId: true, quantity: true, subtotal: true, costAtSale: true,
        product: { select: { name: true, category: true, costPrice: true } } },
    });
    const byProduct = new Map<string, { name: string; category: string; qty: number; revenue: number; cogs: number | null }>();
    for (const item of items) {
      const row = byProduct.get(item.productId) ?? {
        name: item.product.name,
        category: item.product.category || "General",
        qty: 0,
        revenue: 0,
        cogs: 0,
      };
      row.qty += item.quantity;
      row.revenue += item.subtotal;
      const unitCost = item.costAtSale ?? item.product.costPrice;
      row.cogs = row.cogs !== null && unitCost > 0 ? row.cogs + item.quantity * unitCost : null;
      byProduct.set(item.productId, row);
    }
    rows.push(["Product", "Category", "Qty sold", "Revenue", "Cost of goods", "Gross profit"].join(","));
    for (const row of [...byProduct.values()].sort((a, b) => b.revenue - a.revenue)) {
      rows.push(
        [
          row.name,
          row.category,
          formatQuantity(row.qty),
          row.revenue.toFixed(2),
          row.cogs === null ? null : round2(row.cogs),
          row.cogs === null ? null : round2(row.revenue - row.cogs),
        ]
          .map(csvCell)
          .join(","),
      );
    }
  }

  // BOM first so Excel opens the UTF-8 accents/barcodes correctly.
  const body = "\ufeff" + rows.join("\r\n") + "\r\n";
  const filename = `milan-reports-${reportKind}-${params.get("from")}-to-${params.get("to")}.csv`;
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
