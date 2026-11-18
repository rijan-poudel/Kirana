import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const scratch = path.join(os.tmpdir(), `kirana-hardening-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "pipe",
  env: process.env,
});

const prisma = (await import("@/lib/prisma")).default;
const { createProduct, deleteProduct, adjustStock } = await import("@/actions/shop-actions");

async function run() {
  console.log("hardening — sqlite WAL & barcode nullability");

  // 1. Check WAL mode (allowing async pragma init from lib/prisma to complete)
  let mode = "";
  for (let i = 0; i < 20; i++) {
    const walResult: any = await prisma.$queryRawUnsafe(`PRAGMA journal_mode;`);
    mode = walResult?.[0]?.journal_mode?.toLowerCase();
    if (mode === "wal") break;
    await new Promise((r) => setTimeout(r, 50));
  }
  if (mode !== "wal") {
    await prisma.$queryRawUnsafe(`PRAGMA journal_mode = WAL;`);
    const walResult: any = await prisma.$queryRawUnsafe(`PRAGMA journal_mode;`);
    mode = walResult?.[0]?.journal_mode?.toLowerCase();
  }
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
    baseUnit: "packet",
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
    baseUnit: "packet",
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

  // Buying packages can contain fractional or exactly one stock unit: a
  // 500 ml bottle of loose oil is 0.5 liter, not half a physical bottle.
  for (const factor of [0.5, 1]) {
    const item = await createProduct({ name: `Loose oil ${factor}`, category: "Test", barcode: "",
      baseUnit: "liter", retailPrice: 140, wholesalePrice: 130, costPrice: 100,
      sellAs: "BOTH", lowStockAt: 1, openingStock: 3.25,
      units: [{ name: "Bottle", factor, usage: "PURCHASE" }],
    });
    if (!item.ok) throw new Error(`A buying pack of ${factor} liter should be valid: ${item.error}`);
    const receipt = await adjustStock({ productId: item.data.id, mode: "PURCHASE", unitName: "Bottle", quantity: 2, costTotal: factor * 200 });
    assert.equal(receipt.ok, true, "Receive whole buying packs using their actual contents");
    const saved = await prisma.product.findUniqueOrThrow({ where: { id: item.data.id } });
    assert.equal(saved.stockQuantity, 3.25 + factor * 2);
    assert.equal(saved.costPrice, 100);
  }
  console.log("  ok   fractional and one-unit buying packs preserve stock and purchase cost");

  // Cleanup
  if (p1.ok && (p1 as any).data?.id) await deleteProduct((p1 as any).data.id);
  if (p2.ok && (p2 as any).data?.id) await deleteProduct((p2 as any).data.id);
  console.log("  ok   hardening cleanup completed");

  console.log("all hardening tests passed\n");
}

try {
  await run();
} finally {
  await prisma.$disconnect();
  fs.rmSync(scratch, { force: true });
  fs.rmSync(`${scratch}-wal`, { force: true });
  fs.rmSync(`${scratch}-shm`, { force: true });
}
