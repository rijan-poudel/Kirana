/**
 * Curated starter catalog of staple Nepali grocery products.
 * Automatically seeded on clean installations so the counter is functional on first launch.
 */

export interface StarterProduct {
  id: string;
  name: string;
  category: string;
  barcode: string | null;
  retailPrice: number;
  wholesalePrice: number;
  costPrice: number;
  stockQuantity: number;
  baseUnit: string;
  lowStockAt: number;
  units: Array<{ id: string; name: string; factor: number }>;
}

export const STARTER_PRODUCTS: StarterProduct[] = [
  {
    id: "prod-staple-01",
    name: "Rice (Mansuli)",
    category: "Staples",
    barcode: "9800000000055",
    retailPrice: 92,
    wholesalePrice: 85,
    costPrice: 80,
    stockQuantity: 150,
    baseUnit: "kg",
    lowStockAt: 25,
    units: [{ id: "unit-01-1", name: "Bora (25kg)", factor: 25 }],
  },
  {
    id: "prod-staple-02",
    name: "Rice (Jeera Masino)",
    category: "Staples",
    barcode: "9800000000062",
    retailPrice: 130,
    wholesalePrice: 122,
    costPrice: 115,
    stockQuantity: 60,
    baseUnit: "kg",
    lowStockAt: 25,
    units: [{ id: "unit-02-1", name: "Bora (25kg)", factor: 25 }],
  },
  {
    id: "prod-staple-03",
    name: "Sugar (Sakhar)",
    category: "Staples",
    barcode: "9800000000079",
    retailPrice: 95,
    wholesalePrice: 88,
    costPrice: 82,
    stockQuantity: 70,
    baseUnit: "kg",
    lowStockAt: 20,
    units: [{ id: "unit-03-1", name: "Bora (50kg)", factor: 50 }],
  },
  {
    id: "prod-staple-04",
    name: "Atta (Flour)",
    category: "Staples",
    barcode: "9800000000086",
    retailPrice: 75,
    wholesalePrice: 68,
    costPrice: 62,
    stockQuantity: 80,
    baseUnit: "kg",
    lowStockAt: 20,
    units: [{ id: "unit-04-1", name: "Bora (25kg)", factor: 25 }],
  },
  {
    id: "prod-staple-05",
    name: "Musuro Dal (Red Lentil)",
    category: "Staples",
    barcode: "9800000000093",
    retailPrice: 165,
    wholesalePrice: 155,
    costPrice: 145,
    stockQuantity: 40,
    baseUnit: "kg",
    lowStockAt: 10,
    units: [],
  },
  {
    id: "prod-staple-06",
    name: "Salt (1kg Packet)",
    category: "Staples",
    barcode: "9800000000017",
    retailPrice: 40,
    wholesalePrice: 34,
    costPrice: 30,
    stockQuantity: 60,
    baseUnit: "pcs",
    lowStockAt: 15,
    units: [{ id: "unit-06-1", name: "Carton", factor: 24 }],
  },
  {
    id: "prod-oil-01",
    name: "Mustard Oil (Toriko Tel)",
    category: "Oil & Ghee",
    barcode: "9800000000109",
    retailPrice: 285,
    wholesalePrice: 272,
    costPrice: 255,
    stockQuantity: 45,
    baseUnit: "liter",
    lowStockAt: 10,
    units: [{ id: "unit-oil-1", name: "Tin (15L)", factor: 15 }],
  },
  {
    id: "prod-snack-01",
    name: "Wai Wai Noodles",
    category: "Snacks",
    barcode: "9800000000031",
    retailPrice: 20,
    wholesalePrice: 18,
    costPrice: 16,
    stockQuantity: 90,
    baseUnit: "pcs",
    lowStockAt: 24,
    units: [
      { id: "unit-waiwai-1", name: "Pack", factor: 12 },
      { id: "unit-waiwai-2", name: "Carton", factor: 30 },
    ],
  },
  {
    id: "prod-snack-02",
    name: "Chiyapati (Tea 250g)",
    category: "Snacks",
    barcode: "9800000000116",
    retailPrice: 170,
    wholesalePrice: 160,
    costPrice: 148,
    stockQuantity: 25,
    baseUnit: "pcs",
    lowStockAt: 5,
    units: [],
  },
  {
    id: "prod-house-01",
    name: "Lifebuoy Soap",
    category: "Household",
    barcode: "9800000000048",
    retailPrice: 65,
    wholesalePrice: 58,
    costPrice: 52,
    stockQuantity: 40,
    baseUnit: "pcs",
    lowStockAt: 10,
    units: [{ id: "unit-soap-1", name: "Dozen", factor: 12 }],
  },
];
