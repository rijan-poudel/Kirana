/**
 * Centralized Category Color Palette
 *
 * Defines consistent, cohesive pastel color pairings (background, text, border,
 * and dot indicator) for grocery product categories.
 * Replaces ad-hoc string-hash generators with a deliberate, high-contrast,
 * WCAG-compliant commercial palette.
 */

export interface CategoryColorTheme {
  id: string;
  nameEn: string;
  nameNe: string;
  bg: string;
  text: string;
  border: string;
  dot: string;
  badgeBg: string;
}

const CATEGORY_MAP: Record<string, CategoryColorTheme> = {
  // Grains & Rice (warm cream / golden wheat)
  rice: {
    id: "rice",
    nameEn: "Rice & Grains",
    nameNe: "चामल तथा खाद्यान्न",
    bg: "bg-amber-50 ",
    text: "text-amber-900 ",
    border: "border-amber-200 ",
    dot: "bg-amber-500",
    badgeBg: "bg-amber-100/70 text-amber-800  ",
  },
  // Oils & Ghee (warm sunshine / yellow)
  oil: {
    id: "oil",
    nameEn: "Oils & Ghee",
    nameNe: "तेल तथा घ्यु",
    bg: "bg-yellow-50 ",
    text: "text-yellow-900 ",
    border: "border-yellow-200 ",
    dot: "bg-yellow-500",
    badgeBg: "bg-yellow-100/70 text-yellow-800  ",
  },
  // Pulses & Dal (earthy terracotta / orange)
  dal: {
    id: "dal",
    nameEn: "Lentils & Dal",
    nameNe: "दाल तथा गेडागुडी",
    bg: "bg-orange-50 ",
    text: "text-orange-900 ",
    border: "border-orange-200 ",
    dot: "bg-orange-500",
    badgeBg: "bg-orange-100/70 text-orange-800  ",
  },
  // Spices & Masala (rich saffron / red-orange)
  spices: {
    id: "spices",
    nameEn: "Spices & Salt",
    nameNe: "मसला तथा नुन",
    bg: "bg-rose-50 ",
    text: "text-rose-900 ",
    border: "border-rose-200 ",
    dot: "bg-rose-500",
    badgeBg: "bg-rose-100/70 text-rose-800  ",
  },
  // Tea & Beverages (sage / fresh green)
  tea: {
    id: "tea",
    nameEn: "Tea & Coffee",
    nameNe: "चिया तथा कफी",
    bg: "bg-emerald-50 ",
    text: "text-emerald-900 ",
    border: "border-emerald-200 ",
    dot: "bg-emerald-500",
    badgeBg: "bg-emerald-100/70 text-emerald-800  ",
  },
  // Snacks, Noodles, Biscuits (warm coral)
  snacks: {
    id: "snacks",
    nameEn: "Snacks & Noodles",
    nameNe: "खाजा तथा चाउचाउ",
    bg: "bg-red-50 ",
    text: "text-red-900 ",
    border: "border-red-200 ",
    dot: "bg-red-500",
    badgeBg: "bg-red-100/70 text-red-800  ",
  },
  // Soaps & Cleaning (crisp sky blue)
  cleaning: {
    id: "cleaning",
    nameEn: "Soaps & Detergents",
    nameNe: "साबुन तथा सरसफाइ",
    bg: "bg-sky-50 ",
    text: "text-sky-900 ",
    border: "border-sky-200 ",
    dot: "bg-sky-500",
    badgeBg: "bg-sky-100/70 text-sky-800  ",
  },
  // Personal Care (soft lilac / lavender)
  personal: {
    id: "personal",
    nameEn: "Personal Care",
    nameNe: "व्यक्तिगत हेरचाह",
    bg: "bg-purple-50 ",
    text: "text-purple-900 ",
    border: "border-purple-200 ",
    dot: "bg-purple-500",
    badgeBg: "bg-purple-100/70 text-purple-800  ",
  },
  // Dairy & Eggs (creamy teal / mint)
  dairy: {
    id: "dairy",
    nameEn: "Dairy & Bakery",
    nameNe: "डेरी तथा बेकरी",
    bg: "bg-teal-50 ",
    text: "text-teal-900 ",
    border: "border-teal-200 ",
    dot: "bg-teal-500",
    badgeBg: "bg-teal-100/70 text-teal-800  ",
  },
  // Cold drinks & Juice (cool cyan)
  beverages: {
    id: "beverages",
    nameEn: "Cold Drinks",
    nameNe: "चिसो पेय",
    bg: "bg-cyan-50 ",
    text: "text-cyan-900 ",
    border: "border-cyan-200 ",
    dot: "bg-cyan-500",
    badgeBg: "bg-cyan-100/70 text-cyan-800  ",
  },
  // Default / General
  default: {
    id: "default",
    nameEn: "General Goods",
    nameNe: "अन्य सामान",
    bg: "bg-slate-50 ",
    text: "text-slate-900 ",
    border: "border-slate-200 ",
    dot: "bg-slate-400",
    badgeBg: "bg-slate-100 text-slate-800  ",
  },
};

/**
 * Resolves a category name to a cohesive pastel palette.
 * Matches keywords flexibly (e.g. "Rice", "चाउचाउ", "Masala", "Soap").
 */
export function getCategoryTheme(categoryName?: string | null): CategoryColorTheme {
  if (!categoryName) return CATEGORY_MAP.default;
  const raw = categoryName.toLowerCase().trim();

  if (raw.includes("rice") || raw.includes("चामल") || raw.includes("grain") || raw.includes("flour") || raw.includes("आटा")) {
    return CATEGORY_MAP.rice;
  }
  if (raw.includes("oil") || raw.includes("तेल") || raw.includes("ghee") || raw.includes("घ्यु")) {
    return CATEGORY_MAP.oil;
  }
  if (raw.includes("dal") || raw.includes("दाल") || raw.includes("pulse") || raw.includes("lentil") || raw.includes("गेडागुडी")) {
    return CATEGORY_MAP.dal;
  }
  if (raw.includes("spice") || raw.includes("मसला") || raw.includes("masala") || raw.includes("salt") || raw.includes("नुन") || raw.includes("sugar") || raw.includes("चिनी")) {
    return CATEGORY_MAP.spices;
  }
  if (raw.includes("tea") || raw.includes("चिया") || raw.includes("coffee") || raw.includes("कफी")) {
    return CATEGORY_MAP.tea;
  }
  if (raw.includes("snack") || raw.includes("खाजा") || raw.includes("noodle") || raw.includes("चाउचाउ") || raw.includes("biscuit") || raw.includes("बिस्कुट")) {
    return CATEGORY_MAP.snacks;
  }
  if (raw.includes("soap") || raw.includes("साबुन") || raw.includes("detergent") || raw.includes("सरफ") || raw.includes("clean") || raw.includes("सफाइ")) {
    return CATEGORY_MAP.cleaning;
  }
  if (raw.includes("care") || raw.includes("हेयर") || raw.includes("paste") || raw.includes("ब्रस") || raw.includes("shampoo")) {
    return CATEGORY_MAP.personal;
  }
  if (raw.includes("milk") || raw.includes("दुध") || raw.includes("dairy") || raw.includes("डेरी") || raw.includes("bread") || raw.includes("पाउरोटी")) {
    return CATEGORY_MAP.dairy;
  }
  if (raw.includes("drink") || raw.includes("beverage") || raw.includes("पेय") || raw.includes("juice") || raw.includes("coke")) {
    return CATEGORY_MAP.beverages;
  }

  return CATEGORY_MAP.default;
}

export const ALL_CATEGORY_THEMES = Object.values(CATEGORY_MAP);
