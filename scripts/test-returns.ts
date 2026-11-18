/**
 * Returns & Exchanges unit tests: tests stock restoration and ledger/khata adjustments
 * on returns using real server actions against a throwaway SQLite DB.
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

const scratch = path.join(os.tmpdir(), `kirana-returns-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "pipe",
  env: process.env,
});

const prisma = (await import("@/lib/prisma")).default;
const { checkout, processReturn, getRecentSalesBills, searchReturnableBills } = await import("@/actions/shop-actions");

try {
  console.log("returns — stock restoration & ledger adjustments");

  // 1. Seed product & customer
  const sugar = await prisma.product.create({
    data: {
      name: "Sugar 1kg",
      category: "Grocery",
      retailPrice: 100,
      wholesalePrice: 100,
      costPrice: 80,
      stockQuantity: 20,
      baseUnit: "kg",
    },
  });

  const ram = await prisma.customer.create({
    data: {
      name: "Ram Kumar",
      address: "Gaindakot-1",
      phone: "9845111111",
    },
  });

  // 2. Buy 5 kg of sugar
  const checkoutRes = await checkout({
    type: "RETAIL",
    customerId: ram.id,
    newCustomer: null,
    items: [{ productId: sugar.id, quantity: 5 }],
    paidAmount: 500,
  });
  check("checkout succeeds", checkoutRes.ok);

  const productAfterSale = await prisma.product.findUnique({ where: { id: sugar.id } });
  eq("stock drops from 20 to 15", productAfterSale?.stockQuantity, 15);

  // 3. Return 2 kg for cash refund
  const returnRes1 = await processReturn({
    transactionId: checkoutRes.ok ? checkoutRes.data.transactionId : null,
    customerId: null,
    items: [{ productId: sugar.id, quantity: 2, unitPrice: 100, restock: true }],
    refundMethod: "CASH",
    reason: "Damaged bag",
  });
  check("cash return succeeds", returnRes1.ok);

  if (!checkoutRes.ok) throw new Error(checkoutRes.error);
  const byPhone = await getRecentSalesBills(20, "9845111111");
  const byAmount = await getRecentSalesBills(20, "Rs. 500");
  check("bill finder matches customer phone", byPhone.ok && byPhone.data.some((bill) => bill.id === checkoutRes.data.transactionId));
  check("bill finder matches formatted amount", byAmount.ok && byAmount.data.some((bill) => bill.id === checkoutRes.data.transactionId));
  const returnable = await searchReturnableBills(checkoutRes.data.transactionId);
  eq("return picker shows only remaining stock", returnable.ok && returnable.data[0]?.items[0]?.quantity, 3);

  const productAfterReturn1 = await prisma.product.findUnique({ where: { id: sugar.id } });
  eq("stock restocked from 15 to 17", productAfterReturn1?.stockQuantity, 17);

  const returnRecord1 = await prisma.returnRecord.findUnique({
    where: { id: returnRes1.ok ? returnRes1.data.returnRecordId : "" },
    include: { items: true },
  });
  eq("return total is Rs. 200", returnRecord1?.totalRefund, 200);
  eq("return method is CASH", returnRecord1?.refundMethod, "CASH");
  eq("return has 1 item", returnRecord1?.items.length, 1);

  // 4. Return 1 kg for Khata adjustment
  await prisma.customer.update({
    where: { id: ram.id },
    data: { currentBalance: 300 },
  });

  const returnRes2 = await processReturn({
    transactionId: checkoutRes.ok ? checkoutRes.data.transactionId : null,
    customerId: ram.id,
    items: [{ productId: sugar.id, quantity: 1, unitPrice: 100, restock: true }],
    refundMethod: "KHATA",
    reason: "Wrong item",
  });
  check("khata return succeeds", returnRes2.ok);

  const productAfterReturn2 = await prisma.product.findUnique({ where: { id: sugar.id } });
  eq("stock restocked from 17 to 18", productAfterReturn2?.stockQuantity, 18);

  const ramReloaded = await prisma.customer.findUnique({ where: { id: ram.id } });
  eq("ram balance drops by Rs. 100 (from 300 to 200)", ramReloaded?.currentBalance, 200);

  console.log("all returns & exchanges tests passed\n");
} finally {
  await prisma.$disconnect();
  try {
    fs.unlinkSync(scratch);
  } catch {}
}

if (failures > 0) {
  process.exit(1);
}
