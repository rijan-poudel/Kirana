"use server";

import { cookies } from "next/headers";
import type { ActionResult } from "@/lib/types";
import {
  PIN_COOKIE,
  PIN_TTL_MS,
  deletePin,
  getPinSecret,
  getPinStatus,
  isValidPin,
  makeUnlockCookieValue,
  storePin,
  verifyPin,
} from "@/lib/pin";

/**
 * Owner PIN actions (ROADMAP #22). The PIN itself is never stored — only a
 * scrypt hash in AppSetting; unlocking mints an HMAC-signed HttpOnly cookie
 * that the gated pages and actions re-check server-side.
 */

/** Set the PIN (first time, or change while unlocked). */
export async function setOwnerPin(pin: string, confirm: string): Promise<ActionResult<null>> {
  if (!isValidPin(pin)) {
    return { ok: false, error: "The PIN must be 4–8 digits." };
  }
  if (pin !== confirm) {
    return { ok: false, error: "The two PINs don't match — type them again." };
  }
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) {
    return { ok: false, error: "Unlock with the current PIN before changing it." };
  }
  await storePin(pin);
  // Mint a fresh unlock so the owner isn't locked out the moment they set it.
  const secret = await getPinSecret();
  if (secret) {
    (await cookies()).set(PIN_COOKIE, makeUnlockCookieValue(secret), {
      httpOnly: true,
      sameSite: "lax",
      maxAge: PIN_TTL_MS / 1000,
      path: "/",
    });
  }
  return { ok: true, data: null };
}

/** Verify a PIN and unlock the books for this browser for a while. */
export async function unlockOwnerPin(pin: string): Promise<ActionResult<null>> {
  const secret = await getPinSecret();
  if (!secret) return { ok: false, error: "No PIN is set — nothing to unlock." };
  if (!(await verifyPin(pin))) {
    return { ok: false, error: "Wrong PIN — try again." };
  }
  (await cookies()).set(PIN_COOKIE, makeUnlockCookieValue(secret), {
    httpOnly: true,
    sameSite: "lax",
    maxAge: PIN_TTL_MS / 1000,
    path: "/",
  });
  return { ok: true, data: null };
}

/** Lock again immediately (clears the unlock cookie, keeps the PIN). */
export async function lockOwnerPin(): Promise<ActionResult<null>> {
  (await cookies()).delete(PIN_COOKIE);
  return { ok: true, data: null };
}

/** Remove the PIN entirely — only possible while unlocked. */
export async function clearOwnerPin(): Promise<ActionResult<null>> {
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) {
    return { ok: false, error: "Unlock first before removing the PIN." };
  }
  await deletePin();
  (await cookies()).delete(PIN_COOKIE);
  return { ok: true, data: null };
}
