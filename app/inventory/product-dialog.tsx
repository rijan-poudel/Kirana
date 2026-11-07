"use client";

import { packUse } from "@/lib/selling-units";
import { useRef, useState, type FormEvent } from "react";
import { Camera, Loader2, Plus, Trash2 } from "lucide-react";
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
import { ChoiceInput } from "@/components/ui/choice-input";
import { InfoTip } from "@/components/ui/info-tip";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { BASE_UNITS, DEFAULT_LOW_STOCK_AT, PACK_NAMES } from "@/lib/constants";
import { parseInputNumber } from "@/components/form-field";
import type { ProductCardData, ProductInput, SellAs } from "@/lib/types";
import { useLanguage } from "@/components/language";
import { createProduct, updateProduct } from "@/actions/shop-actions";
import ScanDialog from "@/app/scan-dialog";

type ProductDialogProps = {
  target: "new" | ProductCardData | null;
  existingCategories: string[];
  existingUnits: string[];
  existingPacks: string[];
  onClose: () => void;
  onSaved: () => void;
};

export function ProductDialog(props: ProductDialogProps) {
  if (!props.target) return null;
  return <ProductEditor key={props.target === "new" ? "new" : props.target.id} {...props} target={props.target} />;
}

function ProductEditor({
  target,
  existingCategories,
  existingUnits,
  existingPacks,
  onClose,
  onSaved,
}: Omit<ProductDialogProps, "target"> & { target: NonNullable<ProductDialogProps["target"]> }) {
  const { lang } = useLanguage();
  const product = target === "new" ? null : target;
  const initial = {
    name: product?.name ?? "",
    category: product?.category ?? "",
    barcode: product?.barcode ?? "",
    baseUnit: product?.baseUnit ?? "pcs",
    retailPrice: product ? String(product.retailPrice) : "",
    wholesalePrice: product ? String(product.wholesalePrice) : "",
    costPrice: product ? String(product.costPrice) : "",
    stockQuantity: product ? String(product.stockQuantity) : "0",
    lowStockAt: String(product?.lowStockAt ?? DEFAULT_LOW_STOCK_AT),
    sellAs: (product?.sellAs ?? "BOTH") as SellAs,
    units: product?.units.map((u) => ({ name: u.name, factor: String(u.factor), usage: packUse(u) ?? "", wholesalePrice: u.wholesalePrice == null ? "" : String(u.wholesalePrice), retailPrice: u.retailPrice == null ? "" : String(u.retailPrice) })) ?? [],
    expiryDate: product?.expiryDate?.split("T")[0] ?? "",
    imageUrl: product?.imageUrl ?? "",
  };
  const draft = useEntryDraft(`product:${product?.id ?? "new"}`, initial);
  const { name, category, barcode, baseUnit, retailPrice, wholesalePrice, costPrice, stockQuantity, lowStockAt, sellAs, units, expiryDate, imageUrl } = draft.value;
  function set<K extends keyof typeof initial>(key: K, value: (typeof initial)[K]) {
    draft.update((current) => ({ ...current, [key]: value }));
  }
  const [uploadingImage, setUploadingImage] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  function addUnitRow() {
    set("units", [...units, { name: "", factor: "", usage: "", wholesalePrice: "", retailPrice: "" }]);
  }

  function removeUnitRow(idx: number) {
    set("units", units.filter((_, i) => i !== idx));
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
      set("imageUrl", data.imageUrl);
      toast.success(lang === "ne" ? "तस्बिर सुरक्षित भयो।" : "Image uploaded.");
    } catch (err: any) {
      toast.error(err.message || "Failed to upload image");
    } finally {
      setUploadingImage(false);
      if (e.target) e.target.value = "";
    }
  }

  async function handleSubmit(e?: FormEvent, addAnother = false) {
    e?.preventDefault();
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
    if (lowStock && "error" in lowStock) {
      toast.error(lowStock.error);
      return;
    }
    const finalLowStock = lowStock?.value ?? DEFAULT_LOW_STOCK_AT;

    if (units.some((unit) => !unit.name.trim() || !Number.isFinite(Number(unit.factor)) || Number(unit.factor) <= 0)) {
      toast.error("Enter a name and size for each pack, or remove the empty row.");
      return;
    }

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

      draft.clear(addAnother ? { ...initial, category, baseUnit, sellAs } : initial);
      onSaved();
      if (addAnother) nameInputRef.current?.focus();
      else onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to save product");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open={Boolean(target)} onOpenChange={(open) => { if (!open && !saving && !uploadingImage) onClose(); }}>
        <DialogContent glance>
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
                  : "Set the unit you count in and the prices you sell at."}
              </DialogDescription>
            </DialogHeader>

            {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>Continue draft</Button>}
            <fieldset disabled={saving} className="space-y-5 text-sm">
              {/* Product Name */}
              <div className="space-y-2">
                <label htmlFor="product-name-input" className="block font-medium text-ink">
                  {lang === "ne" ? "सामानको नाम *" : "Product Name *"}
                </label>
                <Input
                  ref={nameInputRef}
                  id="product-name-input"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder="e.g. Mansuli Rice (चामल) 25kg"
                />
              </div>

              {/* Category & Barcode */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="product-category" className="block font-medium text-ink">
                    {lang === "ne" ? "वर्ग (Category)" : "Category"}
                  </label>
                  <ChoiceInput id="product-category" value={category} onChange={(value) => set("category", value)} options={existingCategories} />
                </div>

                <div className="space-y-2">
                  <label htmlFor="product-barcode" className="block font-medium text-ink">
                    {lang === "ne" ? "बारकोड" : "Barcode (EAN/UPC)"}
                  </label>
                  <div className="relative">
                    <Input
                      data-after-choice="product-category"
                      id="product-barcode"
                      value={barcode}
                      onChange={(e) => set("barcode", e.target.value)}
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

              {/* Base Unit & Mode */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="product-base-unit" className="block font-medium text-ink">
                    {lang === "ne" ? "मुख्य एकाइ (Base Unit) *" : "Base Unit *"}
                  </label>
                  <ChoiceInput id="product-base-unit" value={baseUnit} onChange={(value) => set("baseUnit", value)} options={[...new Set([...BASE_UNITS, ...existingUnits])]} />
                </div>

                <div className="space-y-2">
                  <label htmlFor="product-sellAs" className="block font-medium text-ink">
                    {lang === "ne" ? "बिक्री प्रकार (Sell As)" : "Sell As"}
                  </label>
                  <Select value={sellAs} items={{
                    BOTH: lang === "ne" ? "दुवै" : "Retail and wholesale",
                    RETAIL: lang === "ne" ? "खुद्रा मात्र" : "Retail only",
                    WHOLESALE: lang === "ne" ? "थोक मात्र" : "Wholesale only",
                  }} onValueChange={(value) => { if (value) set("sellAs", value); }}>
                    <SelectTrigger id="product-sellAs" data-after-choice="product-base-unit" className="h-10 w-full rounded-xl bg-surface">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectItem value="BOTH">{lang === "ne" ? "दुवै" : "Retail and wholesale"}</SelectItem>
                      <SelectItem value="RETAIL">{lang === "ne" ? "खुद्रा मात्र" : "Retail only"}</SelectItem>
                      <SelectItem value="WHOLESALE">{lang === "ne" ? "थोक मात्र" : "Wholesale only"}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex items-center gap-2 font-semibold">
                Prices
                <InfoTip label="How to enter prices">Enter the price for one {baseUnit || "unit"}. Enter whole-box prices under packs. For example, a box with 12 pieces and a wholesale price of Rs. 600 has 12 pcs per pack and costs Rs. 600 per box.</InfoTip>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-2">
                  <label htmlFor="product-retailPrice" className="block font-medium text-ink">
                    {lang === "ne" ? "प्रति एकाइ खुद्रा दर" : `Retail price per ${baseUnit || "unit"} (Rs.)`}
                  </label>
                  <Input
                    required={sellAs !== "WHOLESALE" && !units.some((unit) =>
                      (unit.usage === "RETAIL" || unit.usage === "BOTH") && Number(unit.retailPrice) > 0
                    )}
                    type="number"
                    step="any"
                    id="product-retailPrice"
                    value={retailPrice}
                    onChange={(e) => set("retailPrice", e.target.value)}
                    placeholder="0.00"
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="product-wholesalePrice" className="block font-medium text-ink">
                    {lang === "ne" ? "थोक दर" : `Wholesale price per ${baseUnit || "unit"} (Rs.)`}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    id="product-wholesalePrice"
                    value={wholesalePrice}
                    onChange={(e) => set("wholesalePrice", e.target.value)}
                    placeholder="Optional"
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="product-costPrice" className="block font-medium text-ink">
                    {lang === "ne" ? "लागत दर" : `Cost per ${baseUnit || "unit"} (Rs.)`}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    id="product-costPrice"
                    value={costPrice}
                    onChange={(e) => set("costPrice", e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>

              {/* Stock Quantity & Threshold */}
              <div className="max-w-xs">
                <div className="space-y-2">
                  <label htmlFor="product-stockQuantity" className="block font-medium text-ink">
                    {lang === "ne" ? "हालको स्टक मौज्दात" : `Stock Quantity (${baseUnit})`}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    id="product-stockQuantity"
                    value={stockQuantity}
                    onChange={(e) => set("stockQuantity", e.target.value)}
                    placeholder="0"
                  />
                </div>

              </div>

              {/* Pack Unit Conversions */}
              <div className="space-y-2 border-t border-border/70 pt-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-medium text-ink">
                    {lang === "ne" ? "थप प्याक एकाइहरू (Pack Units)" : "Packs and boxes"}
                    <InfoTip label="How packs work">A box of 12 pieces adds or removes 12 pcs from stock. Choose Receiving only for cartons you never sell. Use per-unit prices when a pack has no separate price.</InfoTip>
                  </span>
                  <button
                    type="button"
                    onClick={addUnitRow}
                    className="flex items-center gap-1 text-xs font-bold text-brand hover:underline cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add pack</span>
                  </button>
                </div>

                {units.map((u, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <div className="min-w-32 flex-1">
                      <ChoiceInput id={`product-pack-${idx}`} label="Pack type" placeholder="Choose or type a pack"
                        value={u.name} options={[...new Set([...PACK_NAMES, ...existingPacks])]}
                        onChange={(name) => set("units", units.map((unit, index) => index === idx ? { ...unit, name } : unit))} />
                    </div>
                    <div className="flex items-center gap-1 w-32">

                      <Input
                        type="number"
                        step="any"
                        data-after-choice={`product-pack-${idx}`}
                        value={u.factor}
                        onChange={(e) => {
                          const next = [...units];
                          next[idx].factor = e.target.value;
                          set("units", next);
                        }}
                        aria-label={`${baseUnit} per pack`}
                        placeholder={`${baseUnit} per pack`}
                      />
                    </div>
                    <select
                      aria-label={`Use for ${u.name || "pack"}`}
                      className="h-9 rounded-md border border-border bg-surface px-2 text-sm"
                      value={u.usage}
                      onChange={(event) => set("units", units.map((row, index) =>
                        index === idx ? { ...row, usage: event.target.value } : row
                      ))}
                    >
                      <option value="">Use per-unit prices</option>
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
                        onChange={(event) => set("units", units.map((row, index) =>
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
                        onChange={(event) => set("units", units.map((row, index) =>
                          index === idx ? { ...row, wholesalePrice: event.target.value } : row
                        ))}
                      />
                    )}
                    <button
                      type="button"
                      aria-label="Remove pack"
                      onClick={() => removeUnitRow(idx)}
                      className="rounded-full p-1 text-ink-muted hover:text-status-danger-text cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <details className="rounded-xl border border-border">
                <summary className="cursor-pointer px-3 py-2.5 font-medium">
                  {lang === "ne" ? "थप विवरण" : "Photo, expiry & low stock alert"}
                </summary>
                <div className="grid gap-3 border-t border-border p-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="product-lowStockAt" className="block font-medium text-ink">
                    {lang === "ne" ? "कम स्टक सचेत सीमा" : "Low Stock Alert At"}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    id="product-lowStockAt"
                    value={lowStockAt}
                    onChange={(e) => set("lowStockAt", e.target.value)}
                    placeholder="10"
                  />
                </div>
              <div className="space-y-2">
                <label htmlFor="product-expiryDate" className="block font-medium text-ink">
                  {lang === "ne" ? "म्याद सकिने मिति (Expiry Date)" : "Batch Expiry Date"}
                </label>
                <Input
                  type="date"
                  id="product-expiryDate"
                  value={expiryDate}
                  onChange={(e) => set("expiryDate", e.target.value)}
                />
              </div>

                </div>
                <div className="px-3 pb-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="block font-medium text-ink">
                    {lang === "ne" ? "सामानको तस्बिर / क्यामेरा" : "Product Photo / Camera"}
                  </p>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => set("imageUrl", "")}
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
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-muted/40 hover:bg-surface-muted/70 p-2.5 transition-colors cursor-pointer text-ink-muted hover:text-ink text-center"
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
                  </button>
                )}
              </div>

                </div>
              </details>
            </fieldset>

            <DialogFooter showCloseButton={!saving && !uploadingImage}>
              {target === "new" && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={(event) => { if (event.currentTarget.form?.reportValidity()) void handleSubmit(undefined, true); }}
                  disabled={saving || uploadingImage}
                  className="gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{lang === "ne" ? "सुरक्षित गरी अर्को थप्नुहोस्" : "Save & Add Another"}</span>
                </Button>
              )}
              <Button type="submit" disabled={saving || uploadingImage} className="cursor-pointer">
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
          set("barcode", code);
          setScanOpen(false);
          toast.success(`Barcode scanned: ${code}`);
        }}
      />
    </>
  );
}
