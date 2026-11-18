"use client";

import { createContext, useContext, type ReactNode } from "react";
import { LEGACY_SHOP_PROFILE, type ShopProfile } from "@/lib/shop-profile";

const ShopContext = createContext<ShopProfile>(LEGACY_SHOP_PROFILE);
export function ShopProfileProvider({ value, children }: { value: ShopProfile; children: ReactNode }) {
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}
export function useShopProfile() { return useContext(ShopContext); }
