import assert from "node:assert/strict";
import prisma from "@/lib/prisma";
import { checkout } from "@/actions/shop-actions";
import { storePin, deletePin } from "@/lib/pin";

async function run() {
  console.log("credit limit & owner PIN override tests");

  const testKey = `limit-${Date.now()}`;

  // 1. Setup product
  const product = await prisma.product.create({
    data: {
      name: `Credit Test Item ${testKey}`,
      category: "Test",
      barcode: `LIMIT-${Date.now()}`,
      baseUnit: "pcs",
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
    assert.equal(res79.ok, true, "79% udharo bill must succeed without PIN");
    if (!res79.ok) throw new Error((res79 as any).error);

    const custAfter79 = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });
    assert.equal(custAfter79.currentBalance, 790, "customer balance must be Rs. 790 (79%)");
    console.log("  ok   79% bill (Rs. 790) succeeded without override");

    // 4. Test 80% (Udharo of Rs. 10 -> new balance Rs. 800) -> Near limit warning, succeeds without PIN
    const res80 = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 1, unitPrice: 10 }],
      paidAmount: 0, // Rs. 10 on Udharo
    });
    assert.equal(res80.ok, true, "80% udharo bill must succeed without PIN");
    if (!res80.ok) throw new Error((res80 as any).error);

    const custAfter80 = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });
    assert.equal(custAfter80.currentBalance, 800, "customer balance must be Rs. 800 (80%)");
    console.log("  ok   80% bill (Rs. 800 total) succeeded without override");

    // 5. Test 100% (Udharo of Rs. 200 -> new projected balance Rs. 1,000) WITHOUT PIN override
    // Must be blocked at 100%!
    const res100Blocked = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 20, unitPrice: 10 }],
      paidAmount: 0, // Rs. 200 on Udharo
    });
    assert.equal(res100Blocked.ok, false, "100% udharo bill without PIN must be blocked");
    assert.match(
      res100Blocked.error,
      /Credit limit of Rs\. 1000 reached or exceeded/i,
      "rejection must mention credit limit reached/exceeded",
    );

    const custStill80 = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });
    assert.equal(custStill80.currentBalance, 800, "customer balance must remain unchanged at Rs. 800");
    console.log("  ok   100% bill (Rs. 1,000 projected) correctly blocked without PIN");

    // 6. Test with INVALID PIN override -> Must be blocked
    const resWrongPin = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 20, unitPrice: 10 }],
      paidAmount: 0,
      creditOverridePin: "0000", // Wrong PIN
    });
    assert.equal(resWrongPin.ok, false, "override with incorrect PIN must be blocked");
    console.log("  ok   override with incorrect PIN blocked");

    // 7. Test with VALID PIN override ("7890") -> Must succeed and write AuditLog
    const resOverride = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: product.id, quantity: 20, unitPrice: 10 }],
      paidAmount: 0,
      creditOverridePin: "7890", // Correct PIN
      operatorName: "Cashier Ram",
    });
    assert.equal(resOverride.ok, true, "100% udharo bill with valid owner PIN must succeed");
    if (!resOverride.ok) throw new Error((resOverride as any).error);

    const custFinal = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });
    assert.equal(custFinal.currentBalance, 1000, "customer balance must now be Rs. 1,000");
    console.log("  ok   100% bill succeeded with valid owner PIN override");

    // 8. Verify AuditLog entry was written
    const audit = await prisma.auditLog.findFirst({
      where: {
        action: "credit_override",
        summary: { contains: customer.name },
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(audit, "AuditLog entry for credit_override must exist");
    assert.match(audit.summary, /Udharo Rs\. 200/i, "audit summary must mention udharo amount");
    assert.match(audit.summary, /limit Rs\. 1000/i, "audit summary must mention credit limit");

    const detail = JSON.parse(audit.detail || "{}");
    assert.equal(detail.customerId, customer.id, "audit detail customerId must match");
    assert.equal(detail.creditLimit, 1000, "audit detail creditLimit must match");
    assert.equal(detail.udharoAmount, 200, "audit detail udharoAmount must match");
    assert.equal(detail.operator, "Cashier Ram", "audit detail operator must match");
    console.log("  ok   AuditLog entry verified with who/when/customer/amount");
  } finally {
    // Cleanup
    await deletePin();
    await prisma.transactionItem.deleteMany({
      where: { productId: product.id },
    });
    await prisma.stockMove.deleteMany({
      where: { productId: product.id },
    });
    await prisma.payment.deleteMany({
      where: { transaction: { customerId: customer.id } },
    });
    await prisma.transaction.deleteMany({
      where: { customerId: customer.id },
    });
    await prisma.auditLog.deleteMany({
      where: { action: "credit_override", summary: { contains: customer.name } },
    });
    await prisma.customer.delete({ where: { id: customer.id } });
    await prisma.product.delete({ where: { id: product.id } });
    console.log("  ok   cleaned up test data");
  }

  console.log("all credit limit & owner PIN override tests passed\n");
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
