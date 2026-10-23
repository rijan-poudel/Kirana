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
    bg: "bg-amber-50 dark:bg-amber-950/30",
    text: "text-amber-900 dark:text-amber-200",
    border: "border-amber-200 dark:border-amber-800/50",
    dot: "bg-amber-500",
    badgeBg: "bg-amber-100/70 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  },
  // Oils & Ghee (warm sunshine / yellow)
  oil: {
    id: "oil",
    nameEn: "Oils & Ghee",
    nameNe: "तेल तथा घ्यु",
    bg: "bg-yellow-50 dark:bg-yellow-950/30",
    text: "text-yellow-900 dark:text-yellow-200",
    border: "border-yellow-200 dark:border-yellow-800/50",
    dot: "bg-yellow-500",
    badgeBg: "bg-yellow-100/70 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  },
  // Pulses & Dal (earthy terracotta / orange)
  dal: {
    id: "dal",
    nameEn: "Lentils & Dal",
    nameNe: "दाल तथा गेडागुडी",
    bg: "bg-orange-50 dark:bg-orange-950/30",
    text: "text-orange-900 dark:text-orange-200",
    border: "border-orange-200 dark:border-orange-800/50",
    dot: "bg-orange-500",
    badgeBg: "bg-orange-100/70 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  },
  // Spices & Masala (rich saffron / red-orange)
  spices: {
    id: "spices",
    nameEn: "Spices & Salt",
    nameNe: "मसला तथा नुन",
    bg: "bg-rose-50 dark:bg-rose-950/30",
    text: "text-rose-900 dark:text-rose-200",
    border: "border-rose-200 dark:border-rose-800/50",
    dot: "bg-rose-500",
    badgeBg: "bg-rose-100/70 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
  },
  // Tea & Beverages (sage / fresh green)
  tea: {
    id: "tea",
    nameEn: "Tea & Coffee",
    nameNe: "चिया तथा कफी",
    bg: "bg-emerald-50 dark:bg-emerald-950/30",
    text: "text-emerald-900 dark:text-emerald-200",
    border: "border-emerald-200 dark:border-emerald-800/50",
    dot: "bg-emerald-500",
    badgeBg: "bg-emerald-100/70 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  },
  // Snacks, Noodles, Biscuits (warm coral)
  snacks: {
    id: "snacks",
    nameEn: "Snacks & Noodles",
    nameNe: "खाजा तथा चाउचाउ",
    bg: "bg-red-50 dark:bg-red-950/30",
    text: "text-red-900 dark:text-red-200",
    border: "border-red-200 dark:border-red-800/50",
    dot: "bg-red-500",
    badgeBg: "bg-red-100/70 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  },
  // Soaps & Cleaning (crisp sky blue)
  cleaning: {
    id: "cleaning",
    nameEn: "Soaps & Detergents",
    nameNe: "साबुन तथा सरसफाइ",
    bg: "bg-sky-50 dark:bg-sky-950/30",
    text: "text-sky-900 dark:text-sky-200",
    border: "border-sky-200 dark:border-sky-800/50",
    dot: "bg-sky-500",
    badgeBg: "bg-sky-100/70 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  },
  // Personal Care (soft lilac / lavender)
  personal: {
    id: "personal",
    nameEn: "Personal Care",
    nameNe: "व्यक्तिगत हेरचाह",
    bg: "bg-purple-50 dark:bg-purple-950/30",
    text: "text-purple-900 dark:text-purple-200",
    border: "border-purple-200 dark:border-purple-800/50",
    dot: "bg-purple-500",
    badgeBg: "bg-purple-100/70 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300",
  },
  // Dairy & Eggs (creamy teal / mint)
  dairy: {
    id: "dairy",
    nameEn: "Dairy & Bakery",
    nameNe: "डेरी तथा बेकरी",
    bg: "bg-teal-50 dark:bg-teal-950/30",
    text: "text-teal-900 dark:text-teal-200",
    border: "border-teal-200 dark:border-teal-800/50",
    dot: "bg-teal-500",
    badgeBg: "bg-teal-100/70 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300",
  },
  // Cold drinks & Juice (cool cyan)
  beverages: {
    id: "beverages",
    nameEn: "Cold Drinks",
    nameNe: "चिसो पेय",
    bg: "bg-cyan-50 dark:bg-cyan-950/30",
    text: "text-cyan-900 dark:text-cyan-200",
    border: "border-cyan-200 dark:border-cyan-800/50",
    dot: "bg-cyan-500",
    badgeBg: "bg-cyan-100/70 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300",
  },
  // Default / General
  default: {
    id: "default",
    nameEn: "General Goods",
    nameNe: "अन्य सामान",
    bg: "bg-slate-50 dark:bg-slate-900/40",
    text: "text-slate-900 dark:text-slate-200",
    border: "border-slate-200 dark:border-slate-800",
    dot: "bg-slate-400",
    badgeBg: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300",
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
