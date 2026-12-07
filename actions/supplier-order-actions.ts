"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { purchasingUnits, requiresWholeQuantity } from "@/lib/selling-units";
import { round2 } from "@/lib/format";
import type { ActionResult } from "@/lib/types";
import { readSupplierOrderHistory } from "@/lib/supplier-order-history";

export async function getSupplierOrderHistory(query: string, offset = 0): Promise<ActionResult<Awaited<ReturnType<typeof readSupplierOrderHistory>>>> {
  if (typeof query !== "string" || query.length > 100 || !Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
    return { ok: false, error: "Invalid history search." };
  }
  try {
    return { ok: true, data: await readSupplierOrderHistory(query, offset) };
  } catch (error) {
    console.error("Reading supplier order history failed:", error);
    return { ok: false, error: "Couldn’t load order history. Try again." };
  }
}

export async function saveSupplierOrder(input: {
  id: string;
  supplierId: string;
  lines: { productId: string; quantity: number; unitName?: string; unitFactor?: number }[];
}): Promise<ActionResult<{ id: string }>> {
  if (!/^[a-f0-9]{32}$/.test(input.id) || !input.supplierId || !Array.isArray(input.lines) || !input.lines.length) {
    return { ok: false, error: "Choose a supplier and at least one item." };
  }
  if (input.lines.length > 500) return { ok: false, error: "Order up to 500 products at a time." };
  const requested = new Map<string, (typeof input.lines)[number]>();
  for (const line of input.lines) {
    if (!line.productId || requested.has(line.productId) || !Number.isFinite(line.quantity) || line.quantity <= 0 ||
        (line.unitFactor !== undefined && (!Number.isFinite(line.unitFactor) || line.unitFactor <= 0))) {
      return { ok: false, error: "Enter a positive quantity for each distinct item." };
    }
    requested.set(line.productId, { ...line, unitName: line.unitName?.trim() });
  }
  const selection = { id: true, supplierId: true, lines: { select: { productId: true, quantity: true, unitName: true, unitFactor: true } } } as const;
  function matches(order: { supplierId: string; lines: { productId: string; quantity: number; unitName: string; unitFactor: number }[] }) {
    return order.supplierId === input.supplierId && order.lines.length === requested.size && order.lines.every((line) => {
      const wanted = requested.get(line.productId);
      if (!wanted) return false;
      const factor = wanted.unitName ? line.unitFactor : 1;
      return (!wanted.unitName || wanted.unitName.toLowerCase() === line.unitName.toLowerCase()) &&
        (wanted.unitFactor === undefined || wanted.unitFactor === factor) && round2(wanted.quantity * factor) === line.quantity;
    });
  }
  const conflict = { ok: false as const, error: "This order was already saved. Check Supplier orders before placing another." };
  try {
    // A retry is compared to the saved snapshot, even if a product's pack changed since placement.
    const existing = await prisma.supplierOrder.findUnique({ where: { id: input.id }, select: selection });
    if (existing) return matches(existing) ? { ok: true, data: { id: existing.id } } : conflict;
    const order = await prisma.$transaction(async tx => {
      const products = await tx.product.findMany({ where: { archivedAt: null, id: { in: [...requested.keys()] } }, include: { units: true } });
      const byId = new Map(products.map((product) => [product.id, product]));
      const lines = [...requested.values()].map((line) => {
        const product = byId.get(line.productId);
        if (!product) throw new Error("An ordered product is no longer available.");
        // Older clients supplied stored quantities. Current order forms send an explicit pack.
        const unit = line.unitName ? purchasingUnits(product).find((unit) => unit.name.toLowerCase() === line.unitName!.toLowerCase())
          : { name: product.baseUnit, factor: 1 };
        if (!unit) throw new Error(`Choose an available buying pack for ${product.name}.`);
        if (line.unitFactor !== undefined && line.unitFactor !== unit.factor) throw new Error(`The pack size for ${product.name} changed. Reopen the order review.`);
        if (requiresWholeQuantity(unit.name) && !Number.isSafeInteger(line.quantity)) throw new Error(`Order whole ${unit.name} packs for ${product.name}.`);
        const quantity = round2(line.quantity * unit.factor);
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error(`Enter a valid order quantity for ${product.name}.`);
        return { productId: product.id, quantity, unitName: line.unitName ? unit.name : "", unitFactor: unit.factor };
      });
      return tx.supplierOrder.upsert({
        where: { id: input.id }, update: {},
        create: { id: input.id, supplierId: input.supplierId, lines: { create: lines } }, select: selection,
      });
    });
    if (!matches(order)) return conflict;
    revalidatePath("/reorder");
    revalidatePath("/reorder/orders");
    return { ok: true, data: { id: order.id } };
  } catch (error) {
    console.error("Saving supplier order failed:", error);
    return { ok: false, error: error instanceof Error && !('code' in error) ? error.message : "Couldn’t save the order. Check the supplier and products, then retry." };
  }
}

export async function closeSupplierOrder(id: string): Promise<ActionResult> {
  try {
    await prisma.supplierOrder.updateMany({
      where: { id, status: "OPEN" },
      data: { status: "CLOSED", closedAt: new Date() },
    });
    revalidatePath("/reorder");
    revalidatePath("/reorder/orders");
    return { ok: true, data: null };
  } catch (error) {
    console.error("Closing supplier order failed:", error);
    return { ok: false, error: "Couldn’t close the order. Try again." };
  }
}
