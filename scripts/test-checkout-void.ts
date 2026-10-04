/**
 * End-to-end money tests (ROADMAP #27): the checkout math and the void/edit
 * reversals, run against a throwaway SQLite database via the real server
 * actions. Catches what pure-logic tests can't — the exact rupees and stock
 * quantities the ledger actually ends up with.
 *
 * Run (as wired in `npm test`):
 *   KIRANA_TEST_STUBS=1 node --import ./scripts/register-alias.mjs scripts/test-checkout-void.ts
 *
 * KIRANA_TEST_STUBS makes `next/cache` and `next/headers` resolve to no-ops so
 * actions like voidTransaction run outside a Next request scope, and the
 * DATABASE_URL below keeps every assertion on a scratch file — never shop.db.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (!cond) {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    console.log(`  ok   ${name}`);
  }
}
function eq(name: string, actual: unknown, expected: unknown) {
  check(name, actual === expected, `got ${String(actual)}, expected ${String(expected)}`);
}

const scratch = path.join(os.tmpdir(), `kirana-money-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("npx prisma db push --skip-generate", { cwd: path.resolve(import.meta.dirname, ".."), stdio: "pipe", env: process.env });

const prisma = (await import("@/lib/prisma")).default;
const { checkout, voidTransaction, editTransaction, recordPayment } = await import("@/actions/shop-actions");

try {
  // ── Seed: a priced product with a pack size, and a khata customer ──
  const product = await prisma.product.create({
    data: {
      name: "Test Rice",
      category: "Grain",
      retailPrice: 10,
      wholesalePrice: 8,
      costPrice: 6,
      stockQuantity: 100,
      baseUnit: "pcs",
      lowStockAt: 5,
      units: { create: { name: "Dozen", factor: 12 } },
    },
  });
  const customer = await prisma.customer.create({
    data: { name: "Sita Karki", address: "Gaindakot" },
  });

  // ── 1. Plain cash sale ──
  console.log("checkout — cash sale");
  const cash = await checkout({
    type: "RETAIL",
    customerId: null,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 3 }],
    paidAmount: 30,
  });
  eq("walk-in cash sale is PAID", cash.ok && cash.data.paymentStatus, "PAID");
  eq("walk-in cash total", cash.ok && cash.data.totalAmount, 30);
  eq("shelf decremented", (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity, 97);

  // Per-line cost is frozen at sale time: restocking at a new cost must
  // never rewrite the profit a past bill reported.
  eq("cost frozen at sale", (await prisma.transactionItem.findFirst({ where: { productId: product.id } }))?.costAtSale, 6);

  // ── 2. Pack line billed at a round rate: the drift test ──
  console.log("checkout — pack drift");
  const pack = await checkout({
    type: "RETAIL",
    customerId: null,
    newCustomer: null,
    // The counter sends the per-base rate at full precision for a pack billed
    // at Rs. 100/dozen (100/12). The ledger must charge exactly Rs. 100 —
    // rounding first used to land 8.33 × 12 = 99.96.
    items: [{ productId: product.id, quantity: 1, unitName: "Dozen", unitPrice: 100 / 12 }],
    paidAmount: 100,
  });
  eq("a dozen at Rs. 100 charges exactly Rs. 100", pack.ok && pack.data.totalAmount, 100);
  eq("pack line drew 12 base units", (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity, 85);

  // A later sale after a cost change captures the NEW cost; the old line
  // keeps the old one.
  await prisma.product.update({ where: { id: product.id }, data: { costPrice: 9 } });
  await checkout({ type: "RETAIL", customerId: null, newCustomer: null, items: [{ productId: product.id, quantity: 1 }], paidAmount: 10 });
  const costs = await prisma.transactionItem.findMany({ where: { productId: product.id }, orderBy: { id: "asc" } });
  eq("old line keeps its sale-time cost", costs[0]?.costAtSale, 6);
  eq("new line captures the new cost", costs[costs.length - 1]?.costAtSale, 9);

  // ── 3. Udharo sale lands on the khata ──
  console.log("checkout — khata");
  const udharo = await checkout({
    type: "RETAIL",
    customerId: customer.id,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 5 }],
    paidAmount: 0,
  });
  eq("zero-cash bill is UDHARO", udharo.ok && udharo.data.paymentStatus, "UDHARO");
  eq("khata charged the full bill", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 50);
  check(
    "udharo needs a customer",
    !(await checkout({ type: "RETAIL", customerId: null, newCustomer: null, items: [{ productId: product.id, quantity: 1 }], paidAmount: 0 })).ok,
  );

  // ── 4. Advance comes off before new credit ──
  await prisma.customer.update({ where: { id: customer.id }, data: { currentBalance: -30 } }); // holding Rs. 30 advance
  const withAdvance = await checkout({
    type: "RETAIL",
    customerId: customer.id,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 5 }], // Rs. 50
    paidAmount: 0,
  });
  eq("advance applied to the bill", withAdvance.ok && withAdvance.data.advanceApplied, 30);
  eq("only the shortfall goes on khata", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 20);

  // ── 5. Overpay parks as advance on a khata customer ──
  const overpay = await checkout({
    type: "RETAIL",
    customerId: customer.id,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 1 }],
    paidAmount: 15, // Rs. 10 bill, Rs. 5 change kept as advance
  });
  eq("overpay leaves negative balance", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 15);
  check("overpay sale still settles", overpay.ok && overpay.data.dueAmount === 0);

  // ── 6. Void reverses stock, khata and the record together ──
  console.log("void — reversal");
  const beforeVoidStock = (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity ?? 0;
  const voided = await voidTransaction((overpay as { ok: true; data: { transactionId: string } }).data.transactionId);
  eq("void succeeds", voided.ok, true);
  eq("void deletes the record", await prisma.transaction.count({ where: { id: (overpay as { ok: true; data: { transactionId: string } }).data.transactionId } }), 0);
  eq("void restocks the shelf", (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity, beforeVoidStock + 1);
  eq("void reverses the khata charge", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 20);
  check("void wrote an audit row", (await prisma.auditLog.findFirst({ where: { action: "void", summary: { contains: "retail bill" } } })) !== null);

  // ── 7. Voiding a payment puts the udharo back ──
  await recordPayment({ customerId: customer.id, amount: 20 });
  eq("payment clears the khata", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 0);
  const paymentRow = await prisma.transaction.findFirst({ where: { customerId: customer.id, type: "PAYMENT" } });
  await voidTransaction(paymentRow!.id);
  eq("voided payment restores the due", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 20);

  // ── 8. Editing a bill re-prices in place and moves stock by the delta ──
  console.log("edit — in-place correction");
  const bill = await checkout({
    type: "RETAIL",
    customerId: customer.id,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 2 }],
    paidAmount: 0,
  });
  const billId = (bill as { ok: true; data: { transactionId: string } }).data.transactionId;
  const stockBeforeEdit = (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity ?? 0;
  const edited = await editTransaction({
    transactionId: billId,
    items: [{ productId: product.id, quantity: 4, unitPrice: 10 }],
    customerId: customer.id,
    discount: null,
  });
  eq("edited bill re-prices", edited.ok && edited.data.totalAmount, 40);
  eq("edited bill draws the extra stock", (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity, stockBeforeEdit - 2);
  // Balance was Rs. 20 before this bill; the edited bill (Rs. 40, unpaid)
  // brings the khata to Rs. 60.
  eq("edited bill adds the new due to khata", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 60);
  check("edit wrote an audit row", (await prisma.auditLog.findFirst({ where: { action: "edit_bill" } })) !== null);

  if (failures > 0) {
    console.log(`checkout/void tests: ${failures} FAILURES`);
    process.exitCode = 1;
  } else {
    console.log("all checkout/void money tests passed");
  }
} finally {
  await prisma.$disconnect();
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(scratch + suffix, { force: true });
  }
}
