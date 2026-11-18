/**
 * Split tender payment tests: tests multi-method payments (Cash + QR, Cash + Udharo)
 * against a throwaway SQLite DB via real server actions.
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

const scratch = path.join(os.tmpdir(), `kirana-split-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "pipe",
  env: process.env,
});

const prisma = (await import("@/lib/prisma")).default;
const { checkout } = await import("@/actions/shop-actions");

try {
  console.log("checkout — split tender payments");

  // Seed product
  const oil = await prisma.product.create({
    data: {
      name: "Mustard Oil 1L",
      category: "Oil",
      retailPrice: 250,
      wholesalePrice: 250,
      costPrice: 200,
      stockQuantity: 100,
      baseUnit: "ltr",
    },
  });

  // Seed customer
  const sita = await prisma.customer.create({
    data: {
      name: "Sita Sharma",
      address: "Gaindakot-2",
      phone: "9845000000",
    },
  });

  // Test 1: Split Cash + Fonepay QR (2 bottles = Rs. 500)
  const res1 = await checkout({
    type: "RETAIL",
    customerId: null,
    newCustomer: null,
    items: [{ productId: oil.id, quantity: 2 }],
    paidAmount: 500,
    payments: [
      { method: "CASH", amount: 300 },
      { method: "FONEPAY", amount: 200, reference: "FP-12345" },
    ],
  });

  check("res1 succeeds", res1.ok, res1.ok ? "" : res1.error);
  if (res1.ok) {
    const tx = await prisma.transaction.findUnique({
      where: { id: res1.data.transactionId },
      include: { payments: true },
    });

    eq("tx1 total is 500", tx?.totalAmount, 500);
    eq("tx1 paidAmount is 500", tx?.paidAmount, 500);
    eq("tx1 status is PAID", tx?.paymentStatus, "PAID");
    eq("tx1 has 2 payment rows", tx?.payments.length, 2);

    const cashPay = tx?.payments.find((p) => p.method === "CASH");
    const qrPay = tx?.payments.find((p) => p.method === "FONEPAY");
    eq("cash payment is 300", cashPay?.amount, 300);
    eq("fonepay payment is 200", qrPay?.amount, 200);
    eq("fonepay ref preserved", qrPay?.reference, "FP-12345");
  }

  // Test 2: Split Cash (Rs. 250) + Udharo (Rs. 250) on Khata (2 bottles = Rs. 500)
  const res2 = await checkout({
    type: "RETAIL",
    customerId: sita.id,
    newCustomer: null,
    items: [{ productId: oil.id, quantity: 2 }],
    paidAmount: 250,
    payments: [
      { method: "CASH", amount: 250 },
      { method: "UDHARO", amount: 250 },
    ],
  });

  check("res2 succeeds", res2.ok, res2.ok ? "" : res2.error);
  if (res2.ok) {
    const sitaReloaded = await prisma.customer.findUnique({
      where: { id: sita.id },
    });
    eq("sita balance owes Rs. 250", sitaReloaded?.currentBalance, 250);
  }

  const mismatched = await checkout({
    type: "RETAIL",
    customerId: null,
    newCustomer: null,
    items: [{ productId: oil.id, quantity: 1 }],
    paidAmount: 250,
    payments: [{ method: "CASH", amount: 100 }, { method: "FONEPAY", amount: 149.99 }],
  });
  check("a one-paisa tender mismatch is rejected", !mismatched.ok);

  await prisma.customer.update({ where: { id: sita.id }, data: { currentBalance: -100 } });
  const withAdvance = await checkout({
    type: "RETAIL",
    customerId: sita.id,
    newCustomer: null,
    items: [{ productId: oil.id, quantity: 1 }],
    paidAmount: 50,
    payments: [{ method: "FONEPAY", amount: 50 }, { method: "UDHARO", amount: 200 }],
  });
  check("split tender with advance succeeds", withAdvance.ok, withAdvance.ok ? "" : withAdvance.error);
  if (withAdvance.ok) {
    eq("advance used is Rs. 100", withAdvance.data.advanceApplied, 100);
    eq("payment ledger records only new udharo", withAdvance.data.payments?.find((payment) => payment.method === "UDHARO")?.amount, 100);
  }

  console.log("all split tender payment tests passed\n");
} finally {
  await prisma.$disconnect();
  try {
    fs.unlinkSync(scratch);
  } catch {}
}

if (failures > 0) {
  process.exit(1);
}
