import { createHmac, scryptSync, timingSafeEqual } from "crypto";

/**
 * The pure half of the owner PIN: hashing, and the signed unlock cookie.
 *
 * Deliberately free of Prisma, cookies() and the "@/" alias so it can be
 * imported by a plain node test (scripts/test-pin-crypto.ts) — this is the code
 * standing between a guessed PIN and the shop's books, so it gets tested rather
 * than trusted. lib/pin.ts layers storage and request state on top.
 */

export const PIN_COOKIE = "mg-owner-ok";
/** How long one unlock lasts — long enough for a busy owner hour, short
 *  enough that a forgotten unlocked tablet locks itself. */
export const PIN_TTL_MS = 60 * 60 * 1000;

export function isValidPin(pin: string): boolean {
  return /^[0-9]{4,8}$/.test(pin);
}

export function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, salt, 32).toString("hex");
}

/** Constant-time compare of a candidate PIN against the stored hash. */
export function pinMatches(pin: string, hash: string, salt: string): boolean {
  const candidate = Buffer.from(hashPin(pin, salt), "hex");
  const stored = Buffer.from(hash, "hex");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

function signExpiry(expiresAt: number, secret: string): string {
  return createHmac("sha256", secret).update(String(expiresAt)).digest("hex");
}

/** "expiresAt.signature" — verifiable without any session store. */
export function makeUnlockCookieValue(secret: string, now = Date.now()): string {
  const expiresAt = now + PIN_TTL_MS;
  return `${expiresAt}.${signExpiry(expiresAt, secret)}`;
}

export function checkUnlockCookie(value: string | undefined, secret: string, now = Date.now()): boolean {
  if (!value) return false;
  const dot = value.indexOf(".");
  if (dot <= 0) return false;
  const expiresAt = Number(value.slice(0, dot));
  const signature = value.slice(dot + 1);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return false;
  const expected = signExpiry(expiresAt, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
