"use server";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getPinStatus, PIN_COOKIE, requestIsHttps } from "@/lib/pin";
import { hashPin, pinMatches } from "@/lib/pin-crypto";
import { OPERATOR_COOKIE, tokenHash } from "@/lib/billing-operator";
import { writeAuditTx } from "@/lib/audit";
import type { ActionResult } from "@/lib/types";

const lifetime = 8 * 60 * 60 * 1000;

export async function manageOperator(name: string, pin: string, mode: "create" | "reset" | "disable"): Promise<ActionResult> {
  const owner = await getPinStatus();
  if (!owner.pinSet || !owner.unlocked) return { ok: false, error: "Set and unlock the owner PIN first." };
  const username = name.trim().normalize("NFC").toLowerCase();
  if (!username || username.length > 60 || !["create", "reset", "disable"].includes(mode)) return { ok: false, error: "Choose a valid operator name and action." };
  if (mode !== "disable" && !/^\d{6,8}$/.test(pin)) return { ok: false, error: "Use a personal PIN of 6 to 8 digits." };
  try {
    await prisma.$transaction(async tx => {
      if (mode === "disable") {
        await tx.billingOperator.update({ where: { name: username }, data: { disabled: true, sessions: { deleteMany: {} } } });
      } else {
        const salt = randomBytes(16).toString("hex");
        const fields = { salt, pinHash: hashPin(pin, salt) };
        if (mode === "create") await tx.billingOperator.create({ data: { name: username, ...fields } });
        else await tx.billingOperator.update({ where: { name: username }, data: {
          ...fields, failures: 0, lockedUntil: null, disabled: false, sessions: { deleteMany: {} },
        } });
      }
      await writeAuditTx(tx, "operator_account", `Owner account action (${mode}): ${username}`);
    });
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch { return { ok: false, error: "Could not save. Use a new name to create an operator or select an existing name to manage it." }; }
}

export async function operatorLogin(name: string, pin: string): Promise<ActionResult> {
  const invalid = { ok: false as const, error: "Sign-in failed. Check the name and PIN, or wait five minutes after repeated attempts." };
  if (!/^\d{6,8}$/.test(pin)) return invalid;
  const jar = await cookies();
  const previous = jar.get(OPERATOR_COOKIE)?.value;
  const token = randomBytes(32).toString("hex");
  const accepted = await prisma.$transaction(async tx => {
    const operator = await tx.billingOperator.findUnique({ where: { name: name.trim().normalize("NFC").toLowerCase() } });
    const now = new Date();
    if (!operator || operator.disabled || (operator.lockedUntil && operator.lockedUntil > now)) return false;
    if (!pinMatches(pin, operator.pinHash, operator.salt)) {
      const updated = await tx.billingOperator.update({ where: { id: operator.id }, data: { failures: { increment: 1 } } });
      if (updated.failures >= 5) await tx.billingOperator.update({ where: { id: operator.id }, data: { failures: 0, lockedUntil: new Date(+now + 300000) } });
      return false;
    }
    await tx.billingOperator.update({ where: { id: operator.id }, data: { failures: 0, lockedUntil: null } });
    await tx.billingSession.deleteMany({ where: { OR: [{ expiresAt: { lte: now } }, ...(previous ? [{ tokenHash: tokenHash(previous) }] : [])] } });
    await tx.billingSession.create({ data: { tokenHash: tokenHash(token), operatorId: operator.id, expiresAt: new Date(+now + lifetime) } });
    return true;
  });
  if (!accepted) return invalid;
  jar.delete(PIN_COOKIE);
  jar.set(OPERATOR_COOKIE, token, { httpOnly: true, sameSite: "strict", path: "/", maxAge: lifetime / 1000, secure: await requestIsHttps() });
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

export async function operatorLogout(): Promise<ActionResult> {
  const jar = await cookies();
  const token = jar.get(OPERATOR_COOKIE)?.value;
  if (token) await prisma.billingSession.deleteMany({ where: { tokenHash: tokenHash(token) } });
  jar.delete(OPERATOR_COOKIE);
  jar.delete(PIN_COOKIE);
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}
