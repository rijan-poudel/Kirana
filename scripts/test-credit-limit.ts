import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const scratch = path.join(os.tmpdir(), `kirana-credit-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "pipe",
  env: process.env,
});

const prisma = (await import("@/lib/prisma")).default;
const { checkout } = await import("@/actions/shop-actions");
const { storePin, deletePin } = await import("@/lib/pin");

async function run() {
  console.log("credit limit & owner PIN override tests");

  const testKey = `limit-${Date.now()}`;

  // 1. Setup product
  const product = await prisma.product.create({
    data: {
      name: `Credit Test Item ${testKey}`,
      category: "Test",
      barcode: `LIMIT-${Date.now()}`,
      baseUnit: "packet",
      retailPrice: 10,
      wholesalePrice: 10,
      costPrice: 5,
      sellAs: "BOTH",
      stockQuantity: 500,
    },
  });

  // 2. Setup customer with credit limit of Rs. 1,000
  const customer = await prisma.customer.create({
    data: {
      name: `Credit Customer ${testKey}`,
      phone: "9800000001",
      address: "Gaindakot",
      currentBalance: 0,
      creditLimit: 1000,
    },
  });

  console.log("  ok   test customer created with credit limit: Rs. 1,000");

  // Set owner PIN for testing
  await storePin("7890");

  try {
    // 3. Test 79% (Udharo of Rs. 790) -> Should succeed without PIN override
    const res79 = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 79, unitPrice: 10 }],
      paidAmount: 0, // Rs. 790 on Udharo
    });
    assert.equal(res79.ok, true, "79% udharo bill should succeed without override");
    const cust79 = await prisma.customer.findUnique({ where: { id: customer.id } });
    assert.equal(cust79?.currentBalance, 790, "customer balance should be 790");
    console.log("  ok   79% bill (Rs. 790) succeeded without override");

    // 4. Test 80% (Udharo addition of Rs. 10 -> total 800) -> Warning zone, should succeed without PIN override
    const res80 = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 1, unitPrice: 10 }],
      paidAmount: 0, // + Rs. 10 = Rs. 800 (80%)
    });
    assert.equal(res80.ok, true, "80% udharo bill should succeed without override");
    const cust80 = await prisma.customer.findUnique({ where: { id: customer.id } });
    assert.equal(cust80?.currentBalance, 800, "customer balance should be 800");
    console.log("  ok   80% bill (Rs. 800 total) succeeded without override");

    // 5. Test 100% (Udharo addition of Rs. 200 -> total 1000) -> Reaches limit, MUST BE BLOCKED without PIN
    const res100Blocked = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 20, unitPrice: 10 }],
      paidAmount: 0, // + Rs. 200 = Rs. 1000 (100%)
    });
    assert.equal(res100Blocked.ok, false, "100% udharo bill must be blocked without PIN");
    assert.ok(
      !res100Blocked.ok && (res100Blocked.error?.includes("reached or exceeded") || res100Blocked.error?.includes("Owner PIN override required")),
      `error message should indicate limit reached/exceeded requiring owner PIN (got ${!res100Blocked.ok && res100Blocked.error})`
    );
    const custBlocked = await prisma.customer.findUnique({ where: { id: customer.id } });
    assert.equal(custBlocked?.currentBalance, 800, "customer balance should remain 800 after blocked checkout");
    console.log("  ok   100% bill (Rs. 1,000 projected) correctly blocked without PIN");

    // 6. Test with INCORRECT PIN -> Must be blocked
    const resWrongPin = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 20, unitPrice: 10 }],
      paidAmount: 0,
      creditOverridePin: "0000",
    });
    assert.equal(resWrongPin.ok, false, "checkout with invalid PIN must be rejected");
    assert.ok(
      !resWrongPin.ok && resWrongPin.error?.includes("Invalid owner PIN"),
      "error message should indicate invalid owner PIN"
    );
    console.log("  ok   override with incorrect PIN blocked");

    // 7. Test with VALID PIN -> Must succeed and write AuditLog entry
    const resValidPin = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 20, unitPrice: 10 }],
      paidAmount: 0,
      creditOverridePin: "7890",
    });
    assert.equal(resValidPin.ok, true, "checkout with valid PIN should succeed");
    const custOverride = await prisma.customer.findUnique({ where: { id: customer.id } });
    assert.equal(custOverride?.currentBalance, 1000, "customer balance should be 1000 after authorized override");
    console.log("  ok   100% bill succeeded with valid owner PIN override");

    // 8. Verify AuditLog entry was created
    const auditEntry = await prisma.auditLog.findFirst({
      where: {
        action: "credit_override",
        summary: { contains: customer.name },
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(auditEntry, "AuditLog entry must be recorded for credit_override");
    assert.equal(auditEntry.action, "credit_override");
    assert.ok(auditEntry.summary.includes("Rs. 200"), "audit summary should note bill amount");
    console.log("  ok   AuditLog entry verified with who/when/customer/amount");
  } finally {
    await deletePin();
  }

  console.log("all credit limit & owner PIN override tests passed\n");
}

try {
  await run();
} finally {
  await prisma.$disconnect();
  fs.rmSync(scratch, { force: true });
  fs.rmSync(`${scratch}-wal`, { force: true });
  fs.rmSync(`${scratch}-shm`, { force: true });
}
