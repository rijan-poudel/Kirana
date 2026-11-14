import prisma from "@/lib/prisma";
import { readSupplierOrderHistory, serializeSupplierOrder, supplierOrderDetails } from "@/lib/supplier-order-history";
import SupplierOrdersClient from "./supplier-orders-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Supplier orders" };

export default async function SupplierOrdersPage() {
  const [open, history] = await Promise.all([
    prisma.supplierOrder.findMany({
      where: { status: "OPEN" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: supplierOrderDetails,
    }),
    readSupplierOrderHistory(),
  ]);

  return <SupplierOrdersClient open={open.map(serializeSupplierOrder)} history={history} />;
}
