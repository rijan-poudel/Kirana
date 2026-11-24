// Product category colors are decorative and stay separate from workflow status colors.
interface CategoryColorTheme {
  bg: string;
  border: string;
  dot: string;
}

const CATEGORY_MAP: Record<string, CategoryColorTheme> = {
  // Grains & Rice (warm cream / golden wheat)
  rice: {
    bg: "bg-amber-50",
    border: "border-amber-200",
    dot: "bg-amber-500",
  },
  // Oils & Ghee (warm sunshine / yellow)
  oil: {
    bg: "bg-yellow-50",
    border: "border-yellow-200",
    dot: "bg-yellow-500",
  },
  // Pulses & Dal (earthy terracotta / orange)
  dal: {
    bg: "bg-orange-50",
    border: "border-orange-200",
    dot: "bg-orange-500",
  },
  // Spices & Masala (rich saffron / red-orange)
  spices: {
    bg: "bg-rose-50",
    border: "border-rose-200",
    dot: "bg-rose-500",
  },
  // Tea & Beverages (sage / fresh green)
  tea: {
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    dot: "bg-emerald-500",
  },
  // Snacks, Noodles, Biscuits (warm coral)
  snacks: {
    bg: "bg-red-50",
    border: "border-red-200",
    dot: "bg-red-500",
  },
  // Soaps & Cleaning (crisp sky blue)
  cleaning: {
    bg: "bg-sky-50",
    border: "border-sky-200",
    dot: "bg-sky-500",
  },
  // Personal Care (soft lilac / lavender)
  personal: {
    bg: "bg-purple-50",
    border: "border-purple-200",
    dot: "bg-purple-500",
  },
  // Dairy & Eggs (creamy teal / mint)
  dairy: {
    bg: "bg-teal-50",
    border: "border-teal-200",
    dot: "bg-teal-500",
  },
  // Cold drinks & Juice (cool cyan)
  beverages: {
    bg: "bg-cyan-50",
    border: "border-cyan-200",
    dot: "bg-cyan-500",
  },
  // Default / General
  default: {
    bg: "bg-slate-50",
    border: "border-slate-200",
    dot: "bg-slate-400",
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
