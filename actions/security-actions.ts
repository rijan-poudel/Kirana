"use server";

import { cookies, headers } from "next/headers";
import type { ActionResult } from "@/lib/types";
import { writeAudit } from "@/lib/audit";
import {
  PIN_COOKIE,
  PIN_TTL_MS,
  clearPinFailures,
  deletePin,
  getPinSecret,
  getPinStatus,
  isValidPin,
  makeUnlockCookieValue,
  pinLockRemainingMs,
  registerPinFailure,
  storePin,
  verifyPin,
} from "@/lib/pin";

/**
 * Owner PIN actions (ROADMAP #22). The PIN itself is never stored — only a
 * scrypt hash in AppSetting; unlocking mints an HMAC-signed HttpOnly cookie
 * that the gated pages and actions re-check server-side.
 */

/**
 * The unlock cookie carries a 1-hour books-open grant, so it only crosses the
 * air when the request itself is TLS (the phone proxy marks itself with
 * x-forwarded-proto). On plain-HTTP LAN serving the cookie stays non-secure —
 * Secure cookies are dropped by the browser, which would break unlocking —
 * but the security card tells the owner to prefer the HTTPS proxy.
 */
async function requestIsHttps(): Promise<boolean> {
  const h = await headers();
  return (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
}

async function setUnlockCookie(secret: string): Promise<void> {
  (await cookies()).set(PIN_COOKIE, makeUnlockCookieValue(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: await requestIsHttps(),
    maxAge: PIN_TTL_MS / 1000,
    path: "/",
  });
}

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
  await clearPinFailures();
  await writeAudit("pin", "Owner PIN was set or changed");
  // Mint a fresh unlock so the owner isn't locked out the moment they set it.
  const secret = await getPinSecret();
  if (secret) {
    await setUnlockCookie(secret);
  }
  return { ok: true, data: null };
}

/** Verify a PIN and unlock the books for this browser for a while. */
export async function unlockOwnerPin(pin: string): Promise<ActionResult<null>> {
  const secret = await getPinSecret();
  if (!secret) return { ok: false, error: "No PIN is set — nothing to unlock." };
  // Brute-force guard: without it, a 4-digit PIN falls to minutes of scripted
  // guesses from any browser on the shop WiFi.
  const lockRemaining = await pinLockRemainingMs();
  if (lockRemaining > 0) {
    const minutes = Math.ceil(lockRemaining / 60000);
    return {
      ok: false,
      error: `Too many wrong attempts — wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`,
    };
  }
  if (!(await verifyPin(pin))) {
    const attempts = await registerPinFailure();
    const left = 5 - attempts;
    return {
      ok: false,
      error:
        left > 0
          ? `Wrong PIN — ${left} attempt${left === 1 ? "" : "s"} left before a 5-minute lock.`
          : "Wrong PIN — the lock refuses attempts for 5 minutes.",
    };
  }
  await clearPinFailures();
  await setUnlockCookie(secret);
  return { ok: true, data: null };
}

/** Verify owner PIN without setting cookie — used for single inline overrides (e.g. credit limit). */
export async function verifyOwnerPinAction(pin: string): Promise<ActionResult<{ verified: boolean }>> {
  const secret = await getPinSecret();
  if (!secret) {
    return { ok: true, data: { verified: true } };
  }
  const match = await verifyPin(pin);
  if (!match) {
    return { ok: false, error: "Incorrect owner PIN — verification failed." };
  }
  return { ok: true, data: { verified: true } };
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
  await writeAudit("pin", "Owner PIN removed — the books are open to everyone");
  return { ok: true, data: null };
}
