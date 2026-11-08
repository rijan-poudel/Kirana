import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import SupplierOrdersClient from "./supplier-orders-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Supplier orders" };

const details = {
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

export default async function SupplierOrdersPage() {
  const [open, history] = await Promise.all([
    prisma.supplierOrder.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "desc" }, include: details }),
    prisma.supplierOrder.findMany({
      where: { status: { in: ["RECEIVED", "CLOSED"] } },
      orderBy: { closedAt: "desc" },
      take: 20,
      include: details,
    }),
  ]);

  function serialize(order: Prisma.SupplierOrderGetPayload<{ include: typeof details }>) {
    return {
      id: order.id,
      status: order.status,
      createdAt: order.createdAt.toISOString(),
      closedAt: order.closedAt?.toISOString() ?? null,
      supplier: order.supplier,
      lines: order.lines.map(({ id, quantity, receivedQuantity, product }) => ({ id, quantity, receivedQuantity, product })),
    };
  }

  return <SupplierOrdersClient open={open.map(serialize)} history={history.map(serialize)} />;
}
