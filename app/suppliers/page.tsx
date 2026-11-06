import { round2 } from "@/lib/format";
import { getSuppliers } from "@/actions/shop-actions";
import SuppliersClient from "./suppliers-client";
import type { SupplierData } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata = { title: "Suppliers" };

export default async function SuppliersPage() {
  // The action is the single source of truth for how a supplier's balance and
  // lifetime totals are derived, so the list and the ledger can't disagree.
  const response = await getSuppliers();
  if (!response.ok) throw new Error(response.error);
  const suppliers: SupplierData[] = response.data;
  const totalOwed = round2(suppliers.reduce((sum, s) => sum + Math.max(s.balance, 0), 0));

  return <SuppliersClient suppliers={suppliers} totalOwed={totalOwed} />;
}
