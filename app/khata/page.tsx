import prisma from "@/lib/prisma";
import type { CustomerOption } from "@/lib/types";
import KhataClient from "./khata-client";

export const dynamic = "force-dynamic";

export const metadata = { title: "Udharo Khata" };

export default async function KhataPage() {
  const customers = await prisma.customer.findMany({
    orderBy: [{ isFavorite: "desc" }, { currentBalance: "desc" }, { name: "asc" }],
  });

  const options: CustomerOption[] = customers.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    pan: c.pan,
    address: c.address,
    currentBalance: c.currentBalance,
    creditLimit: c.creditLimit,
    isFavorite: c.isFavorite,
  }));

  return <KhataClient customers={options} />;
}
