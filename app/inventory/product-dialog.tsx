"use client";

import { packUse } from "@/lib/selling-units";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, Image as ImageIcon, Loader2, Plus, Trash2, X as CloseIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BASE_UNITS, DEFAULT_LOW_STOCK_AT } from "@/lib/constants";
import { parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import type { ProductCardData, ProductInput, SellAs } from "@/lib/types";
import { useLanguage } from "@/components/language";
import { createProduct, updateProduct } from "@/actions/shop-actions";
import ScanDialog from "@/app/scan-dialog";

export function ProductDialog({
  target,
  existingCategories,
  onClose,
  onSaved,
}: {
  target: "new" | ProductCardData | null;
  existingCategories: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { lang } = useLanguage();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [barcode, setBarcode] = useState("");
  const [baseUnit, setBaseUnit] = useState("pcs");
  const [retailPrice, setRetailPrice] = useState("");
  const [wholesalePrice, setWholesalePrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [stockQuantity, setStockQuantity] = useState("");
  const [lowStockAt, setLowStockAt] = useState(String(DEFAULT_LOW_STOCK_AT));
  const [sellAs, setSellAs] = useState<SellAs>("BOTH");
  const [units, setUnits] = useState<{ name: string; factor: string; usage: string; wholesalePrice: string; retailPrice: string }[]>([]);
  const [expiryDate, setExpiryDate] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!target) return;
    if (target === "new") {
      setName("");
      setCategory(existingCategories[0] || "General");
      setBarcode("");
      setBaseUnit("pcs");
      setRetailPrice("");
      setWholesalePrice("");
      setCostPrice("");
      setStockQuantity("0");
      setLowStockAt(String(DEFAULT_LOW_STOCK_AT));
      setSellAs("BOTH");
      setUnits([]);
      setExpiryDate("");
      setImageUrl("");
    } else {
      setName(target.name);
      setCategory(target.category || "");
      setBarcode(target.barcode || "");
      setBaseUnit(target.baseUnit);
      setRetailPrice(String(target.retailPrice));
      setWholesalePrice(String(target.wholesalePrice));
      setCostPrice(String(target.costPrice));
      setStockQuantity(String(target.stockQuantity));
      setLowStockAt(String(target.lowStockAt));
      setSellAs(target.sellAs as SellAs);
      setUnits(target.units.map((u) => ({ name: u.name, factor: String(u.factor), usage: packUse(u) ?? "", wholesalePrice: u.wholesalePrice == null ? "" : String(u.wholesalePrice), retailPrice: u.retailPrice == null ? "" : String(u.retailPrice) })));
      setExpiryDate(target.expiryDate ? target.expiryDate.split("T")[0] : "");
      setImageUrl(target.imageUrl || "");
    }
  }, [target, existingCategories]);

  if (!target) return null;

  function addUnitRow() {
    setUnits((prev) => [...prev, { name: "", factor: "", usage: "", wholesalePrice: "", retailPrice: "" }]);
  }

  function removeUnitRow(idx: number) {
    setUnits((prev) => prev.filter((_, i) => i !== idx));
  }

  function compressImage(file: File): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 400;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(file);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              if (blob) resolve(blob);
              else resolve(file);
            },
            "image/webp",
            0.85
          );
        };
        img.onerror = () => reject(new Error("Failed to process image"));
        img.src = e.target?.result as string;
      };
      reader.onerror = () => reject(new Error("Failed to read image file"));
      reader.readAsDataURL(file);
    });
  }

  async function handleImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const blob = await compressImage(file);
      const fd = new FormData();
      fd.append("file", blob, "photo.webp");
      if (target && typeof target === "object" && target.id) {
        fd.append("productId", target.id);
      }
      const res = await fetch("/api/upload-product-image", { method: "POST", body: fd });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      setImageUrl(data.imageUrl);
      toast.success(lang === "ne" ? "तस्बिर सुरक्षित भयो।" : "Image uploaded.");
    } catch (err: any) {
      toast.error(err.message || "Failed to upload image");
    } finally {
      setUploadingImage(false);
      if (e.target) e.target.value = "";
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    if (!name.trim()) {
      toast.error(lang === "ne" ? "सामानको नाम आवश्यक छ।" : "Product name is required.");
      return;
    }

    const rPrice = retailPrice.trim() ? parseInputNumber(retailPrice) : { value: 0 };
    if ("error" in rPrice) {
      toast.error(rPrice.error);
      return;
    }

    const wPrice = wholesalePrice.trim()
      ? parseInputNumber(wholesalePrice)
      : sellAs === "RETAIL" || units.some((unit) => unit.usage === "WHOLESALE" || unit.usage === "BOTH") ? { value: 0 } : rPrice;
    if ("error" in wPrice) {
      toast.error(wPrice.error);
      return;
    }

    const cPrice = costPrice.trim() ? parseInputNumber(costPrice) : { value: 0 };
    if ("error" in cPrice) {
      toast.error(cPrice.error);
      return;
    }

    const stockQty = stockQuantity.trim() ? parseInputNumber(stockQuantity) : { value: 0 };
    if ("error" in stockQty) {
      toast.error(stockQty.error);
      return;
    }

    const lowStock = lowStockAt.trim() ? parseInputNumber(lowStockAt) : null;
    const finalLowStock = lowStock && !("error" in lowStock) ? lowStock.value : DEFAULT_LOW_STOCK_AT;

    // Validated pack units
    const validUnits = units
      .filter((u) => u.name.trim() && parseFloat(u.factor) > 0)
      .map((u) => ({
        name: u.name.trim(), factor: parseFloat(u.factor), usage: u.usage || null,
        retailPrice: u.retailPrice.trim() ? Number(u.retailPrice) : null,
        wholesalePrice: u.wholesalePrice.trim() ? Number(u.wholesalePrice) : null,
      }));

    const input: ProductInput = {
      name: name.trim(),
      category: category.trim() || "General",
      barcode: barcode.trim(),
      baseUnit,
      retailPrice: rPrice.value,
      wholesalePrice: wPrice.value,
      costPrice: cPrice.value,
      openingStock: stockQty.value,
      lowStockAt: finalLowStock,
      sellAs,
      units: validUnits,
      expiryDate: expiryDate ? new Date(expiryDate).toISOString() : null,
      imageUrl: imageUrl.trim() || null,
    };

    setSaving(true);
    try {
      if (target === "new") {
        const res = await createProduct(input);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(lang === "ne" ? `${name} नयाँ सामान दर्ता भयो।` : `Created ${name}`);
      } else if (target && typeof target === "object") {
        const res = await updateProduct(target.id, input);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(lang === "ne" ? `${name} अद्यावधिक भयो।` : `Updated ${name}`);
      }

      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to save product");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAndAddAnother() {
    if (saving || target !== "new") return;

    if (!name.trim()) {
      toast.error(lang === "ne" ? "सामानको नाम आवश्यक छ।" : "Product name is required.");
      nameInputRef.current?.focus();
      return;
    }

    const rPrice = retailPrice.trim() ? parseInputNumber(retailPrice) : { value: 0 };
    if ("error" in rPrice) {
      toast.error(rPrice.error);
      return;
    }

    const wPrice = wholesalePrice.trim()
      ? parseInputNumber(wholesalePrice)
      : sellAs === "RETAIL" || units.some((unit) => unit.usage === "WHOLESALE" || unit.usage === "BOTH") ? { value: 0 } : rPrice;
    if ("error" in wPrice) {
      toast.error(wPrice.error);
      return;
    }

    const cPrice = costPrice.trim() ? parseInputNumber(costPrice) : { value: 0 };
    if ("error" in cPrice) {
      toast.error(cPrice.error);
      return;
    }

    const stockQty = stockQuantity.trim() ? parseInputNumber(stockQuantity) : { value: 0 };
    if ("error" in stockQty) {
      toast.error(stockQty.error);
      return;
    }

    const lowStock = lowStockAt.trim() ? parseInputNumber(lowStockAt) : null;
    const finalLowStock = lowStock && !("error" in lowStock) ? lowStock.value : DEFAULT_LOW_STOCK_AT;

    const validUnits = units
      .filter((u) => u.name.trim() && parseFloat(u.factor) > 0)
      .map((u) => ({
        name: u.name.trim(), factor: parseFloat(u.factor), usage: u.usage || null,
        retailPrice: u.retailPrice.trim() ? Number(u.retailPrice) : null,
        wholesalePrice: u.wholesalePrice.trim() ? Number(u.wholesalePrice) : null,
      }));

    const input: ProductInput = {
      name: name.trim(),
      category: category.trim() || "General",
      barcode: barcode.trim(),
      baseUnit,
      retailPrice: rPrice.value,
      wholesalePrice: wPrice.value,
      costPrice: cPrice.value,
      openingStock: stockQty.value,
      lowStockAt: finalLowStock,
      sellAs,
      units: validUnits,
      expiryDate: expiryDate ? new Date(expiryDate).toISOString() : null,
      imageUrl: imageUrl.trim() || null,
    };

    setSaving(true);
    try {
      const res = await createProduct(input);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        lang === "ne"
          ? `${name} दर्ता भयो! अर्को सामान थप्नुहोस्।`
          : `Created ${name}! Ready for next product.`
      );
      onSaved();
      // Keep category and baseUnit for rapid entry, clear the rest
      setName("");
      setBarcode("");
      setRetailPrice("");
      setWholesalePrice("");
      setCostPrice("");
      setStockQuantity("0");
      setLowStockAt(String(DEFAULT_LOW_STOCK_AT));
      setUnits([]);
      setExpiryDate("");
      setImageUrl("");
      setTimeout(() => nameInputRef.current?.focus(), 50);
    } catch (err: any) {
      toast.error(err.message || "Failed to save product");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <form onSubmit={handleSubmit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {target === "new"
                  ? lang === "ne" ? "नयाँ सामान दर्ता" : "Add New Product"
                  : lang === "ne" ? "सामानको विवरण सम्पादन" : "Edit Product"}
              </DialogTitle>
              <DialogDescription>
                {lang === "ne"
                  ? "काउन्टर मूल्य, स्टक एकाइ तथा प्याक विवरण।"
                  : "Shelf pricing, base units, pack conversions & stock thresholds."}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 text-xs">
              {/* Product Name */}
              <div className="space-y-1">
                <label className="font-semibold text-ink-muted uppercase">
                  {lang === "ne" ? "सामानको नाम *" : "Product Name *"}
                </label>
                <Input
                  ref={nameInputRef}
                  id="product-name-input"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mansuli Rice (चामल) 25kg"
                />
              </div>

              {/* Category & Barcode */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "वर्ग (Category)" : "Category"}
                  </label>
                  <Input
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g. Rice & Grains"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "बारकोड" : "Barcode (EAN/UPC)"}
                  </label>
                  <div className="relative">
                    <Input
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="Scan or type..."
                    />
                    <button
                      type="button"
                      onClick={() => setScanOpen(true)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-muted hover:text-brand cursor-pointer"
                      title="Scan barcode with camera"
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Product Photo / Camera */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-ink-muted uppercase text-xs">
                    {lang === "ne" ? "सामानको तस्बिर / क्यामेरा" : "Product Photo / Camera"}
                  </label>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl("")}
                      className="text-status-danger-text hover:underline text-xs font-semibold cursor-pointer"
                    >
                      {lang === "ne" ? "तस्बिर हटाउनुहोस्" : "Remove photo"}
                    </button>
                  )}
                </div>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImagePick}
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                />
                {imageUrl ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-muted/30 p-2">
                    <img
                      src={imageUrl}
                      alt={name || "Product"}
                      className="h-12 w-12 rounded-xl object-cover border border-border bg-white shrink-0 shadow-2xs"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-ink truncate text-xs">
                        {imageUrl.split("/").pop()?.split("?")[0] || "product-image.webp"}
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingImage}
                        className="mt-0.5 text-brand font-semibold hover:underline text-xs cursor-pointer"
                      >
                        {uploadingImage
                          ? (lang === "ne" ? "अपलोड हुँदैछ..." : "Uploading...")
                          : (lang === "ne" ? "तस्बिर फेर्नुहोस्" : "Change photo")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => !uploadingImage && fileInputRef.current?.click()}
                    className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-surface-muted/40 hover:bg-surface-muted/70 p-2.5 transition-colors cursor-pointer text-ink-muted hover:text-ink text-center"
                  >
                    {uploadingImage ? (
                      <Loader2 className="h-4 w-4 animate-spin text-brand" />
                    ) : (
                      <Camera className="h-4 w-4 text-brand" />
                    )}
                    <span className="text-xs font-semibold">
                      {uploadingImage
                        ? (lang === "ne" ? "अपलोड हुँदैछ..." : "Compressing & uploading...")
                        : (lang === "ne" ? "तस्बिर छान्नुहोस् वा फोटो खिच्नुहोस्" : "Choose photo or take picture")}
                    </span>
                  </div>
                )}
              </div>

              {/* Base Unit & Mode */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "मुख्य एकाइ (Base Unit) *" : "Base Unit *"}
                  </label>
                  <select
                    value={baseUnit}
                    onChange={(e) => setBaseUnit(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border bg-surface px-3 font-semibold text-ink outline-none"
                  >
                    {BASE_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "बिक्री प्रकार (Sell As)" : "Sell As"}
                  </label>
                  <select
                    value={sellAs}
                    onChange={(e) => setSellAs(e.target.value as SellAs)}
                    className="h-10 w-full rounded-xl border border-border bg-surface px-3 font-semibold text-ink outline-none"
                  >
                    <option value="BOTH">Retail & Wholesale (दुवै)</option>
                    <option value="RETAIL">Retail Only (खुद्रा मात्र)</option>
                    <option value="WHOLESALE">Wholesale Only (थोक मात्र)</option>
                  </select>
                </div>
              </div>

              {/* Pricing: Retail, Wholesale, Cost */}
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "प्रति एकाइ खुद्रा दर" : "Retail / base unit (Rs.)"}
                  </label>
                  <Input
                    required={sellAs !== "WHOLESALE" && !units.some((unit) =>
                      (unit.usage === "RETAIL" || unit.usage === "BOTH") && Number(unit.retailPrice) > 0
                    )}
                    type="number"
                    step="any"
                    value={retailPrice}
                    onChange={(e) => setRetailPrice(e.target.value)}
                    placeholder="0.00"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "थोक दर" : "Wholesale / base unit (Rs.)"}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    value={wholesalePrice}
                    onChange={(e) => setWholesalePrice(e.target.value)}
                    placeholder="Optional"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "लागत दर" : "Cost (Rs.)"}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>

              {/* Stock Quantity & Threshold */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "हालको स्टक मौज्दात" : `Stock Quantity (${baseUnit})`}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(e.target.value)}
                    placeholder="0"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "कम स्टक सचेत सीमा" : "Low Stock Alert At"}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    value={lowStockAt}
                    onChange={(e) => setLowStockAt(e.target.value)}
                    placeholder="10"
                  />
                </div>
              </div>

              {/* Expiry Date */}
              <div className="space-y-1">
                <label className="font-semibold text-ink-muted uppercase">
                  {lang === "ne" ? "म्याद सकिने मिति (Expiry Date)" : "Batch Expiry Date"}
                </label>
                <Input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                />
              </div>

              {/* Pack Unit Conversions */}
              <div className="space-y-2 border-t border-border/70 pt-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "थप प्याक एकाइहरू (Pack Units)" : "Sellable Pack Units"}
                  </span>
                  <button
                    type="button"
                    onClick={addUnitRow}
                    className="flex items-center gap-1 text-xs font-bold text-brand hover:underline cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Pack</span>
                  </button>
                </div>

                {units.map((u, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <Input
                      value={u.name}
                      onChange={(e) => {
                        const next = [...units];
                        next[idx].name = e.target.value;
                        setUnits(next);
                      }}
                      placeholder="Pack name (ct, box, poka, mala)"
                      className="flex-1"
                    />
                    <div className="flex items-center gap-1 w-32">
                      <span className="text-ink-muted text-xs">×</span>
                      <Input
                        type="number"
                        step="any"
                        value={u.factor}
                        onChange={(e) => {
                          const next = [...units];
                          next[idx].factor = e.target.value;
                          setUnits(next);
                        }}
                        placeholder={`in ${baseUnit}`}
                      />
                    </div>
                    <select
                      aria-label={`Use for ${u.name || "pack"}`}
                      className="h-9 rounded-md border border-border bg-surface px-2 text-sm"
                      value={u.usage}
                      onChange={(event) => setUnits(units.map((row, index) =>
                        index === idx ? { ...row, usage: event.target.value } : row
                      ))}
                    >
                      <option value="">Standard conversion</option>
                      <option value="PURCHASE">Receiving only</option>
                      <option value="WHOLESALE">Wholesale pack</option>
                      <option value="RETAIL">Retail pack</option>
                      <option value="BOTH">Retail and wholesale pack</option>
                    </select>
                    {(u.usage === "RETAIL" || u.usage === "BOTH") && (
                      <Input
                        type="number"
                        min="0.01"
                        step="0.01"
                        aria-label="Retail price per pack"
                        placeholder="Retail / pack"
                        className="w-36"
                        value={u.retailPrice}
                        onChange={(event) => setUnits(units.map((row, index) =>
                          index === idx ? { ...row, retailPrice: event.target.value } : row
                        ))}
                      />
                    )}
                    {(u.usage === "" || u.usage === "WHOLESALE" || u.usage === "BOTH") && (
                      <Input
                        type="number"
                        min="0.01"
                        step="0.01"
                        aria-label="Wholesale price per pack"
                        placeholder="Wholesale / pack"
                        className="w-36"
                        value={u.wholesalePrice}
                        onChange={(event) => setUnits(units.map((row, index) =>
                          index === idx ? { ...row, wholesalePrice: event.target.value } : row
                        ))}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeUnitRow(idx)}
                      className="rounded-full p-1 text-ink-muted hover:text-status-danger-text cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter showCloseButton>
              {target === "new" && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleSaveAndAddAnother}
                  disabled={saving}
                  className="gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{lang === "ne" ? "सुरक्षित गरी अर्को थप्नुहोस्" : "Save & Add Another"}</span>
                </Button>
              )}
              <Button type="submit" disabled={saving} className="cursor-pointer">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {target === "new"
                    ? lang === "ne" ? "सामान सुरक्षित गर्नुहोस्" : "Save Product"
                    : lang === "ne" ? "परिवर्तन सुरक्षित गर्नुहोस्" : "Save Changes"}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Camera scanner for barcode */}
      <ScanDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        onDetected={(code) => {
          setBarcode(code);
          setScanOpen(false);
          toast.success(`Barcode scanned: ${code}`);
        }}
      />
    </>
  );
}
