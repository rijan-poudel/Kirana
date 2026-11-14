import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-order-history-"));
process.env.DATABASE_URL = `file:${path.join(directory, "shop.db")}`;
execFileSync(process.execPath, ["scripts/db-push.mjs", "--skip-generate"], {
  cwd: path.resolve(import.meta.dirname, ".."), env: process.env, stdio: "pipe",
});

const { default: prisma, prismaReady } = await import("@/lib/prisma");
await prismaReady;
const { getSupplierOrderHistory } = await import("@/actions/supplier-order-actions");

try {
  const ordinary = await prisma.supplier.create({ data: { name: "Recent supplier" } });
  const archive = await prisma.supplier.create({ data: { name: "Hidden archive supplier" } });
  const product = await prisma.product.create({ data: { name: "Current rice", category: "Test", stockQuantity: 0, retailPrice: 100, wholesalePrice: 90 } });
  const oldProduct = await prisma.product.create({ data: { name: "Old lentils", category: "Test", stockQuantity: 0, retailPrice: 150, wholesalePrice: 140 } });
  for (let index = 0; index < 43; index += 1) {
    await prisma.supplierOrder.create({ data: {
      id: `history-${String(index).padStart(3, "0")}`,
      supplierId: index === 0 ? archive.id : ordinary.id,
      status: index % 2 ? "CLOSED" : "RECEIVED",
      closedAt: new Date(index === 0 ? "2026-01-01T12:00:00Z" : "2026-01-02T12:00:00Z"),
      lines: { create: { productId: index === 0 ? oldProduct.id : product.id, quantity: 5, receivedQuantity: 3 } },
    } });
  }
  await prisma.supplierOrder.create({ data: {
    id: "open-excluded", supplierId: archive.id,
    lines: { create: { productId: oldProduct.id, quantity: 8 } },
  } });

  const first = await getSupplierOrderHistory("");
  assert(first.ok);
  assert.equal(first.data.orders.length, 20);
  assert.equal(first.data.hasMore, true);
  assert.equal(first.data.orders[0].id, "history-042");
  assert(!first.data.orders.some((order) => order.id === "history-000"));
  const second = await getSupplierOrderHistory("", first.data.nextOffset);
  assert(second.ok);
  assert.equal(second.data.orders.length, 20);
  assert.equal(second.data.hasMore, true);
  const third = await getSupplierOrderHistory("", second.data.nextOffset);
  assert(third.ok);
  assert.equal(third.data.orders.length, 3);
  assert.equal(third.data.hasMore, false);
  const ids = [...first.data.orders, ...second.data.orders, ...third.data.orders].map((order) => order.id);
  assert.equal(new Set(ids).size, 43, "Equal timestamps cannot duplicate or skip orders across pages");

  for (const query of [" HIDDEN ARCHIVE ", "old LENTILS"]) {
    const result = await getSupplierOrderHistory(query);
    assert(result.ok);
    assert.deepEqual(result.data.orders.map((order) => order.id), ["history-000"]);
    assert.equal(result.data.hasMore, false);
    assert.equal(result.data.orders[0].lines[0].product.name, "Old lentils");
    assert.equal(result.data.orders[0].closedAt, "2026-01-01T12:00:00.000Z");
  }
  const empty = await getSupplierOrderHistory("nonexistent supplier");
  assert(empty.ok);
  assert.equal(empty.data.orders.length, 0);
  assert.equal(empty.data.hasMore, false);
  for (const offset of [-1, 0.5, NaN, 1_000_001]) {
    assert.equal((await getSupplierOrderHistory("", offset)).ok, false);
  }
  assert.equal((await getSupplierOrderHistory("x".repeat(101))).ok, false);
  assert.equal((await getSupplierOrderHistory(null as unknown as string)).ok, false);
  console.log("Supplier order archive: complete search, stable pagination, closed-only results and validation passed.");
} finally {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true, force: true });
}
