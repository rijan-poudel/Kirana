import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { nepalDateRange } from "../lib/nepal-billing-date.ts";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-register-"));
process.env.KIRANA_DATA_DIR = directory;
process.env.DATABASE_URL = "file:" + path.join(directory, "shop.db");
execFileSync(process.execPath, ["scripts/db-push.mjs", "--skip-generate"], { stdio: "pipe" });
const { default: prisma, prismaReady } = await import("@/lib/prisma");
const { readSalesRegister, readReturnRegister } = await import("@/lib/sales-register");
try {
  await prismaReady;
  const range = nepalDateRange("2026-11-30", "2026-11-30")!;
  const base = { type: "RETAIL", totalAmount: 20, paidAmount: 20, paymentStatus: "PAID", createdAt: range.gte };
  await prisma.transaction.createMany({ data: [
    ...Array.from({ length: 50 }, (_, i) => ({ ...base, billNumber: "2083/84-" + String(i + 1).padStart(5, "0") })),
    { ...base, id: "legacyabcdefgh", cancelledAt: range.gte },
    { ...base, type: "PAYMENT" }, { ...base, createdAt: range.lt },
  ] });
  const filtered = await readSalesRegister(range, "ABCDEFGH", "cancelled");
  assert.equal(filtered.count, 1);
  assert.equal(filtered.bills[0].id, "legacyabcdefgh");
  assert.equal(filtered.active._sum.totalAmount, 1000);
  assert.equal(filtered.cancelled._sum.totalAmount, 20);
  const numbered = await readSalesRegister(range, "2083/84-00001", "active");
  assert.equal(numbered.count, 1);
  const nepaliRef = "# २०८३/८४-००००१";
  assert.equal((await readSalesRegister(range, nepaliRef, "active")).bills[0].id, numbered.bills[0].id);
  const { searchReturnableBills } = await import("@/actions/shop-actions");
  const returnLookup = await searchReturnableBills(nepaliRef);
  assert.ok(returnLookup.ok);
  assert.deepEqual(returnLookup.data.map(row => row.id), [numbered.bills[0].id]);
  const cancelledLookup = await searchReturnableBills("#ABCDEFGH");
  assert.ok(cancelledLookup.ok);
  assert.equal(cancelledLookup.data.length, 0);
  const last = await readSalesRegister(range, "", "all", "999");
  assert.equal(last.count, 51);
  assert.equal(last.page, 2);
  assert.equal(last.bills.length, 1);
  const previousSale = await prisma.transaction.create({ data: {
    ...base, billNumber: "2083/84-previous", createdAt: new Date(+range.gte - 1),
  } });
  await prisma.returnRecord.createMany({ data: [
    { transactionId: previousSale.id, refundMethod: "KHATA", totalRefund: 10, createdAt: range.gte, reason: "Seal, broken" },
    ...Array.from({ length: 50 }, () => ({ refundMethod: "CASH", totalRefund: 1, createdAt: range.gte })),
    { refundMethod: "CARD", totalRefund: 7, createdAt: range.lt },
  ] });
  const returns = await readReturnRegister(range, "2");
  assert.equal(returns.count, 51);
  assert.equal(returns.rows.length, 1);
  assert.deepEqual(returns.totals.map(g => [g.refundMethod, g._sum.totalRefund]), [["CASH", 50], ["KHATA", 10]]);
  const { GET } = await import("../app/api/export/route.ts");
  const dailyExport = async (from: string, to: string) => GET({
    nextUrl: new URL(`http://localhost/api/export?kind=transactions&from=${from}&to=${to}`),
  } as Parameters<typeof GET>[0]);
  const atMidnight = await (await dailyExport("2026-11-30", "2026-11-30")).text();
  assert.ok(atMidnight.includes("2026-11-30,00:00,#2083/84-00001"), "Sale at Nepal midnight belongs in this day's transaction export");
  assert.ok(!atMidnight.includes("#2083/84-previous"));
  const priorDayCsv = await (await dailyExport("2026-11-29", "2026-11-29")).text();
  assert.ok(priorDayCsv.includes("2026-11-29,23:59,#2083/84-previous"));
  assert.ok(!priorDayCsv.includes("#2083/84-00001"));
  assert.equal((await dailyExport("2026-02-30", "2026-03-01")).status, 400);
  assert.equal((await dailyExport("2026-12-01", "2026-11-30")).status, 400);
  const download = await GET({ nextUrl: new URL("http://localhost/api/export?kind=sales-returns&from=2026-11-30&to=2026-11-30") } as Parameters<typeof GET>[0]);
  assert.equal(download.status, 200);
  const csv = await download.text();
  assert.equal(csv.split("\r\n").length, 52);
  assert.ok(csv.includes(`2083/84-previous,2026-11-29,${previousSale.id},KHATA,10,"Seal, broken"`));
  assert.ok(csv.includes("2026-11-30,,,,CASH,1,"));
  assert.equal((await readSalesRegister(range, "", "all")).active._sum.totalAmount, 1000);
  const customer = await prisma.customer.create({ data: { name: "Test shop", address: "Market" } });
  await prisma.transaction.createMany({ data: ["WHOLESALE", "RETAIL", "PAYMENT", "PAYOUT"].map(type =>
    ({ ...base, type, customerId: customer.id })) });
  const report = (query: string) => GET({ nextUrl: new URL("http://localhost/api/export?" + query) } as Parameters<typeof GET>[0]);
  const khata = await report("kind=khata");
  assert.equal(khata.headers.get("cache-control"), "no-store");
  assert.equal((await khata.text()).split("\r\n")[1].split(",")[7], "2", "Payments and payouts are not bills");

  for (const [name, costs] of [["Loss", [12]], ["Partial cost", [7, 0, 8]]] as const) {
    const product = await prisma.product.create({ data: { name, category: "Test", retailPrice: 10, wholesalePrice: 10, stockQuantity: 0 } });
    await prisma.transactionItem.createMany({ data: costs.map(costAtSale => ({
      transactionId: numbered.bills[0].id, productId: product.id, quantity: 1, unitPrice: 10, subtotal: 10, costAtSale,
    })) });
  }
  const products = await (await report("kind=products&from=2026-11-30&to=2026-11-30")).text();
  assert.ok(products.includes("Loss,Test,1,10.00,12,-2\r\n"), "A loss exports as a spreadsheet number");
  assert.ok(products.includes("Partial cost,Test,3,30.00,,\r\n"), "One missing cost makes the aggregate cost and profit unknown");
  console.log("Register lookup, period totals, pagination and Nepal midnight boundaries passed.");
} finally {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true, force: true });
}
