import type { CheckoutInput } from "./types";

const STORAGE_KEY = "kirana-pending-checkout-v1";

export type PendingCheckout = {
  input: Omit<CheckoutInput, "creditOverridePin" | "attemptId"> & { attemptId: string };
  cashTendered: number | null;
  paymentMethod: "CASH" | "QR" | "UDHARO" | "SPLIT";
};

export function readPendingCheckout(): PendingCheckout | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const attempt = JSON.parse(raw) as PendingCheckout;
    return /^[a-f0-9]{32}$/.test(attempt?.input?.attemptId) && Array.isArray(attempt.input.items) && ["CASH", "QR", "UDHARO", "SPLIT"].includes(attempt.paymentMethod)
      ? attempt
      : null;
  } catch {
    return null;
  }
}

export function storePendingCheckout(attempt: PendingCheckout | null): void {
  try {
    if (attempt) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(attempt));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // The open Counter still retains its in-memory attempt when storage is disabled.
  }
}
