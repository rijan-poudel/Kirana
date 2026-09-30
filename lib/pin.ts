import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";

/**
 * Owner PIN — the lock on the books (ROADMAP #22).
 *
 * One shop, one owner: a single shared PIN (not user accounts) fits how the
 * shop actually runs. Helpers bill from the Counter freely; anything that
 * rewrites the books — Reports, khata edits, voids, refunds — checks here.
 *
 * Storage: scrypt hash + salt in the AppSetting table, so the PIN rides the
 * same nightly backups as the data it protects. "Unlocked" is an HMAC-signed
 * expiry in an HttpOnly cookie — no server-side session store, survives page
 * reloads, dies with the browser or after the TTL.
 */

export const PIN_COOKIE = "mg-owner-ok";
/** How long one unlock lasts — long enough for a busy owner hour, short
 * enough that a forgotten unlocked tablet locks itself. */
export const PIN_TTL_MS = 60 * 60 * 1000;

const PIN_KEYS = ["pinHash", "pinSalt", "pinSecret"] as const;

export function isValidPin(pin: string): boolean {
  return /^[0-9]{4,8}$/.test(pin);
}

function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, salt, 32).toString("hex");
}

async function getSetting(key: string): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

async function putSetting(key: string, value: string): Promise<void> {
  await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

/** Is a PIN configured, and is this browser currently unlocked? */
export async function getPinStatus(): Promise<{ pinSet: boolean; unlocked: boolean }> {
  const [hash, secret, cookieJar] = await Promise.all([getSetting("pinHash"), getSetting("pinSecret"), cookies()]);
  if (!hash || !secret) return { pinSet: false, unlocked: false };
  return { pinSet: true, unlocked: checkUnlockCookie(cookieJar.get(PIN_COOKIE)?.value, secret) };
}

/** Guard for server actions that rewrite the books — returns an error result
 * while the PIN lock is on, so the client UI can never be the only gate. */
export async function assertBooksUnlocked(): Promise<{ ok: true } | { ok: false; error: string }> {
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) {
    return { ok: false, error: "The books are locked — ask the owner to unlock with their PIN." };
  }
  return { ok: true };
}

/** Verify a PIN against the stored hash. False when no PIN is set. */
export async function verifyPin(pin: string): Promise<boolean> {
  const [hash, salt] = await Promise.all([getSetting("pinHash"), getSetting("pinSalt")]);
  if (!hash || !salt) return false;
  const candidate = Buffer.from(hashPin(pin, salt), "hex");
  const stored = Buffer.from(hash, "hex");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

/** Store a new PIN (or replace the old one), minting its salt + cookie secret. */
export async function storePin(pin: string): Promise<void> {
  const salt = randomBytes(16).toString("hex");
  await Promise.all([
    putSetting("pinHash", hashPin(pin, salt)),
    putSetting("pinSalt", salt),
    putSetting("pinSecret", randomBytes(32).toString("hex")),
  ]);
}

/** Remove the PIN entirely — the lock and its cookie go with it. */
export async function deletePin(): Promise<void> {
  await prisma.appSetting.deleteMany({ where: { key: { in: [...PIN_KEYS] } } });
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

/** The cookie secret only exists while a PIN is set — callers verify first. */
export async function getPinSecret(): Promise<string | null> {
  return getSetting("pinSecret");
}
