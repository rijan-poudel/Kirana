import { currentBillingOperator } from "@/lib/billing-operator";
import prisma from "@/lib/prisma";
import { getLang, tFor } from "@/lib/server-lang";
import { OperatorForm } from "./operator-form";

export default async function OperatorPage() {
  const t = tFor(await getLang());
  return <main className="space-y-4">
    <h1 className="text-2xl font-semibold">{t("Counter operator", "काउन्टर कर्मचारी")}</h1>
    <OperatorForm current={await currentBillingOperator(prisma)} />
  </main>;
}
