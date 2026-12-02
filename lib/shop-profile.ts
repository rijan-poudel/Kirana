/** Shared shape for the shop identity; legacy installs retain their branding. */
export type ShopProfile = {
  name: string;
  address: string;
  phone: string;
  pan: string;
  logo: string;
  receiptWidth: number;
};

export const LEGACY_SHOP_PROFILE: ShopProfile = {
  name: "Milan Meat & Grocery",
  address: "Gaindakot, Nawalparasi, Nepal",
  phone: "",
  pan: "",
  logo: "",
  receiptWidth: 76,
};

export const EMPTY_SHOP_PROFILE: ShopProfile = {
  name: "", address: "", phone: "", pan: "", logo: "", receiptWidth: 76,
};

export function validateShopProfile(value: ShopProfile): string | null {
  if (!value || typeof value !== "object") return "Please enter your shop details.";
  for (const key of ["name", "address", "phone", "pan", "logo"] as const) {
    if (typeof value[key] !== "string") return "Please enter valid shop details.";
  }
  if (!value.name.trim() || value.name.trim().length > 100) return "Enter a company name of up to 100 characters.";
  if (value.address.length > 200 || value.phone.length > 40) return "Please shorten the address or phone number.";
  if (value.pan.trim() && !/^\d{9}$/.test(value.pan.trim())) return "Enter the nine digits on your PAN certificate.";
  if (![58, 76, 80].includes(value.receiptWidth)) return "Choose 58, 76, or 80 mm receipt paper.";
  // Only locally encoded raster images. No remote tracking URLs or SVG markup.
  if (value.logo && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value.logo) || value.logo.length > 600_000)) {
    return "Choose a PNG, JPG, or WebP logo under 400 KB after resizing.";
  }
  return null;
}
