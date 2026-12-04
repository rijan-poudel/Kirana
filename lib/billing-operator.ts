import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import type { Prisma } from "@prisma/client";

export const OPERATOR_COOKIE = "kirana-billing-session";
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function currentBillingOperator(tx: Prisma.TransactionClient) {
  const token = (await cookies()).get(OPERATOR_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await tx.billingSession.findUnique({
    where: { tokenHash: tokenHash(token) }, select: { expiresAt: true, operator: { select: { name: true, disabled: true } } },
  });
  return session && !session.operator.disabled && session.expiresAt > new Date() ? session.operator.name : null;
}

export async function requireBillingOperator(tx: Prisma.TransactionClient) {
  if (!await tx.billingOperator.count()) return null;
  const name = await currentBillingOperator(tx);
  if (!name) throw new Error("Sign in under Counter operator before recording this action.");
  return name;
}
