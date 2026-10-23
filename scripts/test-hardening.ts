import assert from "node:assert/strict";
import prisma from "@/lib/prisma";
import { createProduct, deleteProduct } from "@/actions/shop-actions";

async function run() {
  console.log("hardening — sqlite WAL & barcode nullability");

  // 1. Check WAL mode
  const walResult: any = await prisma.$queryRawUnsafe(`PRAGMA journal_mode;`);
  const mode = walResult?.[0]?.journal_mode?.toLowerCase();
  assert.equal(mode, "wal", "journal_mode should be WAL");
  console.log("  ok   sqlite journal_mode is WAL");

  // 2. Check busy_timeout
  const timeoutResult: any = await prisma.$queryRawUnsafe(`PRAGMA busy_timeout;`);
  const timeout = timeoutResult?.[0]?.timeout;
  assert.ok(timeout >= 5000, `busy_timeout should be at least 5000ms (got ${timeout})`);
  console.log("  ok   sqlite busy_timeout >= 5000ms");

  // 3. Test empty barcode nullability with two products
  const p1 = await createProduct({
    name: "Hardening Test Product A",
    category: "Test",
    barcode: "",
    baseUnit: "pcs",
    retailPrice: 10,
    wholesalePrice: 9,
    costPrice: 8,
    sellAs: "BOTH",
    lowStockAt: 5,
    openingStock: 10,
    units: [],
  });
  assert.equal(p1.ok, true, `p1 create should succeed: ${!p1.ok && (p1 as any).error}`);

  const p2 = await createProduct({
    name: "Hardening Test Product B",
    category: "Test",
    barcode: "",
    baseUnit: "pcs",
    retailPrice: 20,
    wholesalePrice: 18,
    costPrice: 15,
    sellAs: "BOTH",
    lowStockAt: 5,
    openingStock: 10,
    units: [],
  });
  assert.equal(p2.ok, true, `p2 create with duplicate empty barcode should succeed: ${!p2.ok && (p2 as any).error}`);

  // Verify in DB that barcode is null, not empty string
  const db1 = await prisma.product.findUnique({ where: { id: (p1 as any).data.id } });
  const db2 = await prisma.product.findUnique({ where: { id: (p2 as any).data.id } });
  assert.equal(db1?.barcode, null, "p1 barcode in DB should be null");
  assert.equal(db2?.barcode, null, "p2 barcode in DB should be null");
  console.log("  ok   multiple empty-string barcodes saved as null without unique collision");

  // Cleanup
  if (p1.ok && (p1 as any).data?.id) await deleteProduct((p1 as any).data.id);
  if (p2.ok && (p2 as any).data?.id) await deleteProduct((p2 as any).data.id);
  console.log("  ok   hardening cleanup completed");

  console.log("all hardening tests passed\n");
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
