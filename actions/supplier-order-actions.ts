"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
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
  lines: { productId: string; quantity: number }[];
}): Promise<ActionResult<{ id: string }>> {
  if (!/^[a-f0-9]{32}$/.test(input.id) || !input.supplierId || !Array.isArray(input.lines) || !input.lines.length) {
    return { ok: false, error: "Choose a supplier and at least one item." };
  }

  const quantities = new Map<string, number>();
  for (const line of input.lines) {
    const quantity = round2(line.quantity);
    if (!line.productId || quantities.has(line.productId) || !Number.isFinite(quantity) || quantity <= 0) {
      return { ok: false, error: "Enter a positive quantity for each distinct item." };
    }
    quantities.set(line.productId, quantity);
  }

  try {
    const order = await prisma.supplierOrder.upsert({
      where: { id: input.id },
      update: {},
      create: {
        id: input.id,
        supplierId: input.supplierId,
        lines: { create: Array.from(quantities, ([productId, quantity]) => ({ productId, quantity })) },
      },
      select: { id: true, supplierId: true, lines: { select: { productId: true, quantity: true } } },
    });
    if (order.supplierId !== input.supplierId || order.lines.length !== quantities.size ||
        order.lines.some((line) => quantities.get(line.productId) !== line.quantity)) {
      return { ok: false, error: "This order was already saved. Check Supplier orders before placing another." };
    }
    revalidatePath("/reorder");
    revalidatePath("/reorder/orders");
    return { ok: true, data: { id: order.id } };
  } catch (error) {
    console.error("Saving supplier order failed:", error);
    return { ok: false, error: "Couldn’t save the order. Check that the supplier and items still exist, then retry." };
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
