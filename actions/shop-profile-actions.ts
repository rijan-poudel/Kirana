"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { assertBooksUnlocked } from "@/lib/pin";
import { validateShopProfile, type ShopProfile } from "@/lib/shop-profile";
import type { ActionResult } from "@/lib/types";

export async function saveShopProfile(profile: ShopProfile): Promise<ActionResult<null>> {
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  const error = validateShopProfile(profile);
  if (error) return { ok: false, error };
  try {
    const entries = Object.entries({
      shopName: profile.name.trim(), shopAddress: profile.address.trim(),
      shopPhone: profile.phone.trim(), shopPan: profile.pan.trim(),
      receiptLogoUrl: profile.logo, receiptWidthMm: String(profile.receiptWidth),
      setupCompleted: "true", setupRequired: "false",
    });
    // Identity and completion commit together, so a failed save never skips setup.
    await prisma.$transaction(entries.map(([key, value]) => prisma.appSetting.upsert({
      where: { key }, update: { value }, create: { key, value },
    })));
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch {
    return { ok: false, error: "Could not save your shop details. Please try again." };
  }
}
