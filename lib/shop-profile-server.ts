import prisma from "@/lib/prisma";
import { cache } from "react";
import { EMPTY_SHOP_PROFILE, LEGACY_SHOP_PROFILE, type ShopProfile } from "@/lib/shop-profile";

export const getShopSetup = cache(async (): Promise<{ profile: ShopProfile; required: boolean }> => {
  const settings = await prisma.appSetting.findMany();
  const values = Object.fromEntries(settings.map(({ key, value }) => [key, value]));
  let required = values.setupRequired === "true" && values.setupCompleted !== "true";
  if (!values.setupCompleted && !values.shopName && !required && settings.length === 0) {
    // A web install can start without the desktop migration bootstrap.
    const counts = await Promise.all([
      prisma.product.count(), prisma.customer.count(), prisma.transaction.count(),
      prisma.supplier.count(), prisma.purchaseBill.count(), prisma.deliveryLog.count(),
    ]);
    required = counts.every((count) => count === 0);
  }
  const defaults = required ? EMPTY_SHOP_PROFILE : LEGACY_SHOP_PROFILE;
  return { required, profile: {
    name: values.shopName ?? defaults.name,
    address: values.shopAddress ?? defaults.address,
    phone: values.shopPhone ?? "", pan: values.shopPan ?? "",
    logo: values.receiptLogoUrl ?? "",
    receiptWidth: [58, 76, 80].includes(Number(values.receiptWidthMm)) ? Number(values.receiptWidthMm) : 76,
  } };
});
