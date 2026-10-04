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
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
