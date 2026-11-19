/**
 * App-wide constants. All values are plain data — safe to import from both
 * server and client components.
 */

export const APP_NAME = "Milan Grocery";
export const APP_LOCATION = "Gaindakot, Nawalparasi, Nepal";

/**
 * The running version, shown in the sidebar footer — the "what am I on?" when
 * an update is discussed. Bump this with every release (the update runbook in
 * README.md steps through it); keep in step with package.json's version.
 */
export const APP_VERSION = "1.1.1";

/** Base units a product's stock can be tracked in. */
export const BASE_UNITS = ["packet", "box", "carton", "bag", "sack", "bundle", "tray", "drum"] as const;
export const PACK_NAMES = ["Carton", "Box", "Pack", "Bundle", "Bag", "Tray", "Dozen"] as const;

/** Default low-stock threshold offered for new products (base units). */
export const DEFAULT_LOW_STOCK_AT = 10;

/**
 * Ready-made pack units offered per base unit when editing a product.
 * Factor = base units contained in one of the unit.
 */
export const UNIT_PRESETS: Record<string, { name: string; factor: number }[]> = {
  pcs: [
    { name: "Dozen", factor: 12 },
    { name: "Pack", factor: 10 },
    { name: "Carton", factor: 30 },
  ],
  kg: [
    { name: "gram", factor: 0.001 },
    { name: "Bora (5kg)", factor: 5 },
    { name: "Quintal", factor: 100 },
  ],
  liter: [
    { name: "ml", factor: 0.001 },
    { name: "Carton (12)", factor: 12 },
  ],
};

/** localStorage key that keeps the active bill alive across page refreshes. */
export const CART_STORAGE_KEY = "milan-grocery-cart-v2";
export const PINNED_CUSTOMER_STORAGE_KEY = "milan_pinned_customer";
