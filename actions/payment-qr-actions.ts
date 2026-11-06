"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { assertBooksUnlocked } from "@/lib/pin";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/lib/types";

/**
 * The shop's payment QR (Fonepay / Khalti / eSewa static QR link). When set,
 * every receipt prints the QR so customers can scan-to-pay at the till. The
 * link is whatever the bank's QR sticker encodes — the owner pastes it once.
 */

const KEY = "paymentQrUrl";

export async function getPaymentQrUrl(): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  return row?.value ?? null;
}

/** A payment QR data URL for receipt printing — null when unset. */
export async function getPaymentQrDataUrl(): Promise<string | null> {
  const url = await getPaymentQrUrl();
  if (!url) return null;
  try {
    const QRCode = (await import("qrcode")).default;
    return await QRCode.toDataURL(url, { margin: 0, width: 160 });
  } catch {
    return null;
  }
}

export async function savePaymentQrUrl(url: string): Promise<ActionResult<null>> {
  // What prints on every receipt is the owner's call.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    const trimmed = url.trim();
    if (trimmed && !/^https?:\/\/\S{4,}$/i.test(trimmed)) {
      return { ok: false, error: "Paste the QR's link — it should start with https:// and nothing else." };
    }
    await prisma.appSetting.upsert({
      where: { key: KEY },
      update: { value: trimmed },
      create: { key: KEY, value: trimmed },
    });
    revalidatePath("/reports");
    revalidatePath("/settings");
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/* ── Receipt paper width ───────────────────────────────────────────────────
 * 58mm compact rolls, 76mm workhorses, 80mm wide rolls — the print CSS reads
 * this so the receipt fills whatever paper is actually in the printer. */

const WIDTH_KEY = "receiptWidthMm";
const WIDTHS = [58, 76, 80] as const;

export async function getReceiptWidthMm(): Promise<number> {
  const row = await prisma.appSetting.findUnique({ where: { key: WIDTH_KEY } });
  const value = Number(row?.value);
  return (WIDTHS as readonly number[]).includes(value) ? value : 76;
}

export async function saveReceiptWidthMm(mm: number): Promise<ActionResult<null>> {
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    if (!(WIDTHS as readonly number[]).includes(mm)) {
      return { ok: false, error: "Receipt width must be 58, 76 or 80 mm." };
    }
    await prisma.appSetting.upsert({
      where: { key: WIDTH_KEY },
      update: { value: String(mm) },
      create: { key: WIDTH_KEY, value: String(mm) },
    });
    revalidatePath("/reports");
    revalidatePath("/settings");
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/* ── Receipt logo ───────────────────────────────────────────────────────────
 * Optional shop brand logo printed at the top of 80mm thermal receipts. */

const LOGO_KEY = "receiptLogoUrl";

export async function getReceiptLogoUrl(): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: LOGO_KEY } });
  return row?.value ?? null;
}

export async function saveReceiptLogoUrl(url: string | null): Promise<ActionResult<null>> {
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    const value = (url ?? "").trim();
    if (!value) {
      await prisma.appSetting.deleteMany({ where: { key: LOGO_KEY } });
    } else {
      await prisma.appSetting.upsert({
        where: { key: LOGO_KEY },
        update: { value },
        create: { key: LOGO_KEY, value },
      });
    }
    revalidatePath("/reports");
    revalidatePath("/settings");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
