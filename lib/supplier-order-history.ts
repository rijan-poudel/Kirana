import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

export const supplierOrderDetails = {
  supplier: { select: { id: true, name: true, phone: true, balance: true } },
  lines: {
    orderBy: { product: { name: "asc" } },
    include: {
      product: {
        select: {
          id: true, name: true, stockQuantity: true, baseUnit: true,
          units: { select: { id: true, name: true, factor: true, usage: true, wholesaleOnly: true }, orderBy: { factor: "desc" } },
        },
      },
    },
  },
} satisfies Prisma.SupplierOrderInclude;

export function serializeSupplierOrder(order: Prisma.SupplierOrderGetPayload<{ include: typeof supplierOrderDetails }>) {
  return {
    id: order.id,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    closedAt: order.closedAt?.toISOString() ?? null,
    supplier: order.supplier,
    lines: order.lines.map(({ id, quantity, receivedQuantity, product, unitName, unitFactor }) => ({ id, quantity, receivedQuantity, product, unitName, unitFactor })),
  };
}

export type SupplierOrderData = ReturnType<typeof serializeSupplierOrder>;

/** Search the complete archive, returning only one small page to the browser. */
export async function readSupplierOrderHistory(query = "", offset = 0) {
  const term = query.trim().slice(0, 100);
  const pageSize = 20;
  const rows = await prisma.supplierOrder.findMany({
    where: {
      status: { in: ["RECEIVED", "CLOSED"] },
      OR: term ? [
        { supplier: { name: { contains: term } } },
        { lines: { some: { product: { name: { contains: term } } } } },
      ] : undefined,
    },
    orderBy: [{ closedAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: pageSize + 1,
    include: supplierOrderDetails,
  });
  return {
    orders: rows.slice(0, pageSize).map(serializeSupplierOrder),
    hasMore: rows.length > pageSize,
    nextOffset: offset + Math.min(rows.length, pageSize),
  };
}
