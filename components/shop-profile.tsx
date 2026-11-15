"use client";

import { createContext, useContext } from "react";
import { LEGACY_SHOP_PROFILE, type ShopProfile } from "@/lib/shop-profile";

const ShopContext = createContext<ShopProfile>(LEGACY_SHOP_PROFILE);
export const ShopProfileProvider = ShopContext.Provider;
export function useShopProfile() { return useContext(ShopContext); }
