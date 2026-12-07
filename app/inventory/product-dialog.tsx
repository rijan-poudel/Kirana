"use client";

import { NativeSelect } from "@/components/ui/native-select";

import { catalogSellingRate, packUse, preferredSellingUnit, requiresWholeQuantity } from "@/lib/selling-units";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, Loader2, Plus } from "lucide-react";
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
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { Input } from "@/components/ui/input";
import { DEFAULT_LOW_STOCK_AT, PACK_NAMES } from "@/lib/constants";
import { FormField, parseInputNumber } from "@/components/form-field";
import type { ProductCardData, ProductInput, SellAs, SupplierOption } from "@/lib/types";
import { useLanguage } from "@/components/language";
import { createProduct, updateProduct } from "@/actions/shop-actions";
import ScanDialog from "@/app/scan-dialog";
import { formatNPR, formatQuantity } from "@/lib/format";
import { entryNumber, entryUnit, openingQuantity, purchaseUnitCost, stockEntryInUnit, type StockEntry, type PurchaseCostEntry } from "@/lib/product-entry";
import { ProductPackFields, type PackDraft } from "./product-pack-fields";

type ProductDialogProps = {
  target: "new" | ProductCardData | null;
  existingCategories: string[];
  existingUnits: string[];
  existingPacks: string[];
  suppliers?: SupplierOption[];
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
  existingPacks,
  suppliers = [],
  onClose,
  onSaved,
}: Omit<ProductDialogProps, "target"> & { target: NonNullable<ProductDialogProps["target"]> }) {
  const { lang, t } = useLanguage();
  const product = target === "new" ? null : target;
  const initial = {
    name: product?.name ?? "",
    supplierId: product?.supplierId ?? "",
    category: product?.category ?? "",
    barcode: product?.barcode ?? "",
    baseUnit: product?.baseUnit ?? "packet",
    retailPrice: product ? String(product.retailPrice) : "",
    wholesalePrice: product ? String(product.wholesalePrice) : "",
    costPrice: product ? String(product.costPrice) : "",
    stockQuantity: product ? String(product.stockQuantity) : "0",
    lowStockAt: String(product?.lowStockAt ?? DEFAULT_LOW_STOCK_AT),
    sellAs: "WHOLESALE" as SellAs,
    units: product?.units.map((u) => ({ name: u.name, factor: String(u.factor), usage: packUse(u) === "PURCHASE" ? "PURCHASE" : "WHOLESALE", wholesalePrice: u.wholesalePrice == null ? (u.retailPrice == null ? "" : String(u.retailPrice)) : String(u.wholesalePrice), retailPrice: u.retailPrice == null ? "" : String(u.retailPrice) })) ?? [],
    expiryDate: product?.expiryDate?.split("T")[0] ?? "",
    imageUrl: product?.imageUrl ?? "",
  };
  const draft = useEntryDraft<typeof initial & { stockEntry?: StockEntry; costEntry?: PurchaseCostEntry; inventoryOnly?: boolean }>(`product:${product?.id ?? "new"}`, initial);
  const { name, category, barcode, baseUnit, wholesalePrice, costPrice, stockQuantity, lowStockAt, sellAs, units, expiryDate, imageUrl } = draft.value;
  const inventoryOnly = draft.value.inventoryOnly ?? false;
  function set<K extends keyof typeof initial>(key: K, value: (typeof initial)[K]) {
    draft.update((current) => ({ ...current, [key]: value }));
    const fieldId = ({ name: "product-name-input", wholesalePrice: "product-sellingPrice", lowStockAt: "product-lowStockAt", costPrice: "product-costPrice" } as Partial<Record<keyof typeof initial, string>>)[key];
    if (fieldId) clearFieldError(fieldId);
  }
  const [uploadingImage, setUploadingImage] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  function clearFieldError(id: string) {
    setFieldErrors((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (formError) errorRef.current?.focus(); }, [formError]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const buyingPacks = units.filter((unit) => unit.name.trim() && Number(unit.factor) > 0 && Number.isFinite(Number(unit.factor)));
  const defaultBuyingUnit = buyingPacks.find((unit) => unit.usage === "PURCHASE")?.name ?? buyingPacks.find((unit) => Number(unit.factor) >= 1)?.name ?? baseUnit;
  const stockUnit = entryUnit(baseUnit, units, draft.value.stockEntry?.unit ?? defaultBuyingUnit);
  const costUnit = entryUnit(baseUnit, units, draft.value.costEntry?.unit ?? defaultBuyingUnit);
  const stockEntry = draft.value.stockEntry?.unit === stockUnit.name
    ? draft.value.stockEntry : stockEntryInUnit(Number(stockQuantity), stockUnit, baseUnit);
  const openingStock = openingQuantity(draft.value.stockEntry, stockQuantity, baseUnit, units);
  const baseCost = purchaseUnitCost(draft.value.costEntry, costPrice, baseUnit, units);
  const purchaseCost = draft.value.costEntry?.unit === costUnit.name
    ? draft.value.costEntry.amount : costPrice.trim() ? entryNumber(Number(costPrice) * costUnit.factor) : "";
  const stockKind = baseUnit === "kg" ? "weight" : baseUnit === "liter" ? "volume" : "item";
  const saleMode = "wholesale" as const;
  const previewProduct = { baseUnit, retailPrice: Number(wholesalePrice) || 0,
    wholesalePrice: Number(wholesalePrice) || 0,
    units: buyingPacks.map((unit) => ({ name: unit.name, factor: Number(unit.factor), usage: unit.usage || null,
      retailPrice: unit.retailPrice.trim() ? Number(unit.retailPrice) : null,
      wholesalePrice: unit.wholesalePrice.trim() ? Number(unit.wholesalePrice) : null,
    })),
  };
  const sellingUnit = preferredSellingUnit(previewProduct, saleMode);
  const sellingPrice = catalogSellingRate(previewProduct, sellingUnit, saleMode);
  const hasSellingPackPrice = units.some((unit) =>
    (unit.usage === "BOTH" || unit.usage === (saleMode === "wholesale" ? "WHOLESALE" : "RETAIL")) &&
    Number(saleMode === "wholesale" ? unit.wholesalePrice : unit.retailPrice) > 0
  );

  function changeBaseUnit(value: string) {
    draft.update((current) => ({ ...current, baseUnit: value, stockEntry: undefined, costEntry: undefined,
      stockQuantity: entryNumber(openingStock), costPrice: entryNumber(baseCost) }));
  }

  function changeOpeningStock(field: "quantity" | "loose", value: string) {
    draft.update((current) => {
      const unit = entryUnit(current.baseUnit, current.units, current.stockEntry?.unit ?? stockUnit.name);
      const entry = current.stockEntry?.unit === unit.name ? current.stockEntry
        : stockEntryInUnit(Number(current.stockQuantity), unit, current.baseUnit);
      return { ...current, stockEntry: { ...entry, [field]: value } };
    });
  }

  function changePack(index: number, changes: Partial<PackDraft>) {
    draft.update((current) => {
      const oldName = current.units[index].name;
      const nextUnits = current.units.map((unit, i) => i === index ? { ...unit, ...changes } : unit);
      const renamed = changes.name !== undefined && changes.name !== oldName;
      return { ...current, units: nextUnits,
        ...(renamed ? {
          stockQuantity: entryNumber(openingQuantity(current.stockEntry, current.stockQuantity, current.baseUnit, current.units)),
          costPrice: entryNumber(purchaseUnitCost(current.costEntry, current.costPrice, current.baseUnit, current.units)),
          stockEntry: current.stockEntry?.unit === oldName ? (changes.name?.trim() ? { ...current.stockEntry, unit: changes.name } : undefined) : current.stockEntry,
          costEntry: current.costEntry?.unit === oldName ? (changes.name?.trim() ? { ...current.costEntry, unit: changes.name } : undefined) : current.costEntry,
        } : {}),
      };
    });
  }

  function addUnitRow() {
    set("units", [...units, { name: "", factor: "", usage: inventoryOnly ? "PURCHASE" : "WHOLESALE", wholesalePrice: "", retailPrice: "" }]);
  }

  function removeUnitRow(idx: number) {
    draft.update((current) => ({ ...current, units: current.units.filter((_, i) => i !== idx),
      stockQuantity: entryNumber(openingQuantity(current.stockEntry, current.stockQuantity, baseUnit, current.units)),
      costPrice: entryNumber(purchaseUnitCost(current.costEntry, current.costPrice, baseUnit, current.units)),
      stockEntry: undefined, costEntry: undefined,
    }));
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
    } catch (err) {
      setFormError((err as Error)?.message || "Failed to upload image");
    } finally {
      setUploadingImage(false);
      if (e.target) e.target.value = "";
    }
  }

  async function handleSubmit(e?: FormEvent, addAnother = false) {
    e?.preventDefault();
    if (saving) return;
    setFormError("");

    if (!name.trim()) {
      setFieldErrors((current) => ({ ...current, "product-name-input": t("Enter a product name.", "सामानको नाम लेख्नुहोस्।") }));
      nameInputRef.current?.focus();
      return;
    }

    const wPrice = !inventoryOnly && wholesalePrice.trim() ? parseInputNumber(wholesalePrice) : { value: 0 };
    if ("error" in wPrice) {
      setFormError(wPrice.error);
      return;
    }

    const cPrice = parseInputNumber(String(baseCost));
    if ("error" in cPrice) {
      setFormError(cPrice.error);
      return;
    }

    const stockQty = parseInputNumber(String(openingStock));
    if ("error" in stockQty) {
      setFormError(stockQty.error);
      return;
    }

    const lowStock = lowStockAt.trim() ? parseInputNumber(lowStockAt) : null;
    if (lowStock && "error" in lowStock) {
      setFormError(lowStock.error);
      return;
    }
    const finalLowStock = lowStock?.value ?? DEFAULT_LOW_STOCK_AT;

    if (units.some((unit) => !unit.name.trim() || !Number.isFinite(Number(unit.factor)) || Number(unit.factor) <= 0)) {
      setFormError("Enter a name and size for each pack, or remove the empty row.");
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
      inventoryOnly,
      name: name.trim(),
      category: category.trim() || "General",
      barcode: barcode.trim(),
      baseUnit,
      supplierId: draft.value.supplierId || null,
      retailPrice: wPrice.value,
      wholesalePrice: wPrice.value,
      costPrice: cPrice.value,
      openingStock: stockQty.value,
      lowStockAt: finalLowStock,
      sellAs: "WHOLESALE",
      units: validUnits,
      expiryDate: expiryDate ? new Date(expiryDate).toISOString() : null,
      imageUrl: imageUrl.trim() || null,
    };

    setSaving(true);
    try {
      if (target === "new") {
        const res = await createProduct(input);
        if (!res.ok) {
          setFormError(res.error);
          return;
        }
        toast.success(lang === "ne" ? `${name} नयाँ सामान दर्ता भयो।` : `Created ${name}`);
      } else if (target && typeof target === "object") {
        const res = await updateProduct(target.id, input);
        if (!res.ok) {
          setFormError(res.error);
          return;
        }
        toast.success(lang === "ne" ? `${name} अद्यावधिक भयो।` : `Updated ${name}`);
      }

      setFieldErrors({});
      draft.clear(addAnother ? { ...initial, category, baseUnit, sellAs } : initial);
      onSaved();
      if (addAnother) nameInputRef.current?.focus();
      else onClose();
    } catch (err) {
      setFormError((err as Error)?.message || "Failed to save product");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open={Boolean(target)} onOpenChange={(open) => { if (!open && !saving && !uploadingImage) onClose(); }}>
        <DialogContent glance="workspace" className="product-entry-dialog">
          <form onSubmit={handleSubmit} className="product-entry-workspace" onInvalidCapture={(event) => {
            const field = event.target as HTMLInputElement;
            const messages: Record<string, string> = {
              "product-name-input": t("Enter a product name.", "सामानको नाम लेख्नुहोस्।"),
              "product-sellingPrice": field.validity.valueMissing ? t("Enter a selling price.", "बिक्री मूल्य लेख्नुहोस्।") : t("Enter a selling price of zero or more.", "शून्य वा बढी बिक्री मूल्य लेख्नुहोस्।"),
              "product-costPrice": t("Enter a purchase cost of zero or more.", "शून्य वा बढी खरिद लागत लेख्नुहोस्।"),
              "product-lowStockAt": t("Enter an alert quantity of zero or more.", "शून्य वा बढी सचेत सीमा लेख्नुहोस्।"),
            };
            if (messages[field.id]) {
              event.preventDefault();
              setFieldErrors((current) => ({ ...current, [field.id]: field.validity.badInput ? t("Enter a valid number.", "मान्य सङ्ख्या लेख्नुहोस्।") : messages[field.id] }));
              if (event.currentTarget.querySelector("input:invalid, select:invalid, textarea:invalid") === field) requestAnimationFrame(() => {
                field.focus();
                field.closest('[data-slot="field"]')?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
              });
            }
            let parent = (event.target as HTMLElement).parentElement;
            while (parent && parent !== event.currentTarget) {
              if (parent instanceof HTMLDetailsElement) parent.open = true;
              parent = parent.parentElement;
            }
          }}>
            <DialogHeader className="bulk-entry-header">
              <DialogTitle>
                {target === "new"
                  ? lang === "ne" ? "नयाँ सामान दर्ता" : "Add New Product"
                  : lang === "ne" ? "सामानको विवरण सम्पादन" : "Edit Product"}
              </DialogTitle>
              <DialogDescription>
                {lang === "ne"
                  ? "काउन्टर मूल्य, स्टक एकाइ तथा प्याक विवरण।"
                  : "Set the smallest pack you record, link its supplier, and add larger pack sizes."}
              </DialogDescription>
            </DialogHeader>

            <div className="product-entry-body">
            <div className="product-entry-fields">
            {draft.saved && <Button type="button" variant="outline" className="mb-4" onClick={() => { setFieldErrors({}); setFormError(""); draft.resume(); }}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
            <fieldset disabled={saving} className="min-w-0 space-y-6 text-sm">
              <section className="space-y-4" aria-labelledby="product-identity-heading">
                <h3 id="product-identity-heading" className="font-semibold">{t("Product details", "सामानको विवरण")}</h3>
                <FormField htmlFor="product-name-input" label={t("Product Name *", "सामानको नाम *")} error={fieldErrors["product-name-input"]}>
                  <Input ref={nameInputRef} id="product-name-input" required autoFocus value={name} onChange={(event) => set("name", event.target.value)} placeholder={stockKind === "weight" ? t("e.g. Loose Mansuli rice", "जस्तै खुला मन्सुली चामल") : stockKind === "volume" ? t("e.g. Mustard oil (loose)", "जस्तै खुला तोरीको तेल") : t("e.g. KitKat 12-piece packet", "जस्तै वाई वाई ७५ ग्राम प्याकेट")} />
                </FormField>
                {!product && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand" checked={inventoryOnly} onChange={e => { draft.update(current => ({ ...current, inventoryOnly: e.target.checked, ...(e.target.checked ? { wholesalePrice: "", units: current.units.map(u => ({ ...u, usage: "PURCHASE", wholesalePrice: "", retailPrice: "" })) } : {}) })); clearFieldError("product-sellingPrice"); }}/>{t("Track stock only — set selling prices later", "स्टक मात्र राख्नुहोस् — बिक्री मूल्य पछि राख्नुहोस्")}</label>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-1.5 text-xs font-medium"><label htmlFor="product-base-unit">{t("Smallest recorded pack", "सबैभन्दा सानो रेकर्ड गर्ने प्याक")}</label>
                    <ChoiceInput id="product-base-unit" disabled={Boolean(product)} value={baseUnit} onChange={changeBaseUnit} options={["packet", "box", "carton", "bag", "sack", "bundle", "tray", "drum", "kg", "liter", ...(inventoryOnly ? ["pcs"] : [])]} />
                  </div>
                  <label className="grid gap-1.5 text-xs font-medium">{t("Supplier", "सप्लायर")}
                    <NativeSelect aria-label={t("Supplier", "सप्लायर")} value={draft.value.supplierId} onChange={(event) => set("supplierId", event.target.value)} className="min-h-11 rounded-xl border border-control-border bg-surface px-3 text-sm">
                      <option value="">{t("Link when receiving a purchase", "खरिद गर्दा जोड्नुहोस्")}</option>
                      {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
                    </NativeSelect>
                  </label>
                </div>
                <p className="text-xs text-ink-muted">{t("Use the smallest pack you track, such as a packet. Add boxes and cartons below.", "तपाईंले गन्ने सबैभन्दा सानो प्याक छान्नुहोस्। बाकस र कार्टन तल थप्नुहोस्।")}</p>
                {product && <p className="text-xs text-ink-muted">{t(`This product keeps its stock unit (${baseUnit}) so existing stock and bills stay consistent.`, `पुरानो स्टक र बिलको हिसाब मिलाउन यो सामानको एकाइ (${baseUnit}) उही राखिन्छ।`)}</p>}
              </section>

              <section className="space-y-4 border-t border-border pt-5" aria-labelledby="product-stock-heading">
                <h3 id="product-stock-heading" className="font-semibold">{t("Stock and purchase cost", "स्टक र खरिद लागत")}</h3>
                <ProductPackFields inventoryOnly={inventoryOnly} units={units} baseUnit={baseUnit} names={[...new Set([...PACK_NAMES, "Sack", "Drum", ...existingPacks])]} onAdd={addUnitRow} onChange={changePack} onRemove={removeUnitRow} />
                {product ? <div className="rounded-xl bg-surface-muted p-3"><p className="font-semibold">{t("Current stock", "हालको स्टक")}: {formatQuantity(product.stockQuantity)} {baseUnit}</p><p className="mt-1 text-xs text-ink-muted">{t("Use Receive stock for goods received, or Count stock to correct the shelf quantity. Editing a product does not change stock.", "आएको सामानका लागि खरिद दर्ता गर्नुहोस्। गनेर मिलाउन स्टक गणना गर्नुहोस्। विवरण सम्पादन गर्दा स्टक बदलिँदैन।")}</p></div> : <div className="space-y-3">
                  <p className="font-semibold">{t("Opening stock", "अहिले कति स्टक छ?")}</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {buyingPacks.length > 0 && <label className="grid gap-1.5 text-xs font-medium">{t("Enter current stock as", "स्टक यो एकाइमा लेख्नुहोस्")}
                      <NativeSelect aria-label={t("Enter current stock as", "स्टक यो एकाइमा लेख्नुहोस्")} value={stockUnit.name} className="min-h-11 rounded-xl border border-control-border bg-surface px-3 text-sm" onChange={(event) => draft.update((current) => ({ ...current, stockEntry: stockEntryInUnit(openingStock, entryUnit(baseUnit, units, event.target.value), baseUnit) }))}>
                        <option value={baseUnit}>{baseUnit}</option>{buyingPacks.map((unit, index) => <option key={index} value={unit.name}>{unit.name} ({unit.factor} {baseUnit})</option>)}
                      </NativeSelect>
                    </label>}
                    <label className="grid gap-1.5 text-xs font-medium">{t(`Number of ${stockUnit.name}`, `${stockUnit.name} को सङ्ख्या`)}
                      <Input id="product-stockQuantity" type="number" inputMode="decimal" min="0" step={requiresWholeQuantity(stockUnit.name) ? "1" : "any"} value={stockEntry.quantity} onChange={(event) => changeOpeningStock("quantity", event.target.value)} />
                    </label>
                    {stockUnit.name !== baseUnit && <label className="grid gap-1.5 text-xs font-medium">{t(`Extra loose ${baseUnit}`, `थप खुला ${baseUnit}`)}
                      <Input type="number" inputMode="decimal" min="0" step="any" value={stockEntry.loose} onChange={(event) => changeOpeningStock("loose", event.target.value)} />
                    </label>}
                  </div>
                  <p className="text-sm font-semibold text-brand-ink" aria-live="polite">{t("Stock to save", "सुरक्षित हुने स्टक")}: {Number.isFinite(openingStock) ? formatQuantity(openingStock) : "—"} {baseUnit}</p>
                </div>}
                <div className="grid gap-3 sm:grid-cols-2">
                  {buyingPacks.length > 0 && <label className="grid content-start gap-1.5 text-xs font-medium">{t("Purchase cost is for", "खरिद लागतको एकाइ")}
                    <NativeSelect aria-label={t("Purchase cost is for", "खरिद लागतको एकाइ")} value={costUnit.name} className="min-h-11 rounded-xl border border-control-border bg-surface px-3 text-sm" onChange={(event) => {
                      const unit = entryUnit(baseUnit, units, event.target.value);
                      draft.update((current) => ({ ...current, costEntry: { unit: unit.name, amount: entryNumber(baseCost * unit.factor) } }));
                    }}>
                      <option value={baseUnit}>1 {baseUnit}</option>{buyingPacks.map((unit, index) => <option key={index} value={unit.name}>1 {unit.name} ({unit.factor} {baseUnit})</option>)}
                    </NativeSelect>
                  </label>}
                  <FormField htmlFor="product-costPrice" label={t(`Cost of 1 ${costUnit.name} (Rs.)`, `१ ${costUnit.name} को लागत (रु.)`)} error={fieldErrors["product-costPrice"]}>
                    <Input id="product-costPrice" aria-label={t(`Cost of 1 ${costUnit.name} (Rs.)`, `१ ${costUnit.name} को लागत (रु.)`)} type="number" inputMode="decimal" min="0" step="any" value={purchaseCost} placeholder={t("Optional", "वैकल्पिक")} onChange={(event) => { draft.update((current) => ({ ...current, costEntry: { unit: costUnit.name, amount: event.target.value } })); clearFieldError("product-costPrice"); }} />
                    {costUnit.name !== baseUnit && baseCost > 0 && <span className="font-normal text-ink-muted">{t("Calculated cost", "हिसाब गरिएको लागत")}: {formatNPR(baseCost)} / {baseUnit}</span>}
                  </FormField>
                </div>
              </section>

              <section className="space-y-4 border-t border-border pt-5" aria-labelledby="product-prices-heading">
                <h3 id="product-prices-heading" className="font-semibold">{t("Selling prices", "बिक्री मूल्य")}</h3>
                <FormField className="max-w-sm" htmlFor="product-sellingPrice" label={t(`Selling price for 1 ${baseUnit} (Rs.)`, `१ ${baseUnit} को बिक्री मूल्य (रु.)`)} error={fieldErrors["product-sellingPrice"]}>
                  {inventoryOnly ? <p className="text-sm text-ink-muted">{t("Not needed for stock tracking. Add a selling price when you want to use billing.", "स्टक राख्न बिक्री मूल्य चाहिँदैन। बिल बनाउनुपर्दा मूल्य थप्नुहोस्।")}</p> : <Input id="product-sellingPrice" aria-label={t(`Selling price for 1 ${baseUnit} (Rs.)`, `१ ${baseUnit} को बिक्री मूल्य (रु.)`)} type="number" inputMode="decimal" min="0" step="any" required={!inventoryOnly && !hasSellingPackPrice} disabled={inventoryOnly} value={wholesalePrice} onChange={(event) => set("wholesalePrice", event.target.value)} placeholder="0.00" className="h-12 text-lg font-semibold" />}
                  {hasSellingPackPrice && <span className="text-xs font-normal text-ink-muted">{t("Leave this empty if you only sell the full packs priced above.", "माथि मूल्य राखिएका पूरा प्याक मात्र बेच्ने भए यो खाली छोड्नुहोस्।")}</span>}
                </FormField>
              </section>

              <details className="rounded-xl border border-border">
                <summary className="cursor-pointer px-3 py-3 font-medium">{t("Category & barcode", "वर्ग र बारकोड")}</summary>
                <div className="grid gap-3 border-t border-border p-3 sm:grid-cols-2">
                  <div className="space-y-1.5"><label htmlFor="product-category" className="text-xs font-medium">{t("Category", "वर्ग")}</label><ChoiceInput id="product-category" value={category} onChange={(value) => set("category", value)} options={existingCategories} /></div>
                  <div className="space-y-1.5"><label htmlFor="product-barcode" className="text-xs font-medium">{t("Barcode", "बारकोड")}</label><div className="relative"><Input id="product-barcode" value={barcode} onChange={(event) => set("barcode", event.target.value)} placeholder={t("Scan or type", "स्क्यान वा टाइप गर्नुहोस्")} className="pr-10" /><button type="button" onClick={() => setScanOpen(true)} aria-label={t("Scan barcode with camera", "क्यामेराबाट बारकोड स्क्यान")} className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-brand-soft"><Camera className="size-4" /></button></div></div>
                </div>
              </details>
              <details className="rounded-xl border border-border">
                <summary className="cursor-pointer px-3 py-2.5 font-medium">
                  {lang === "ne" ? "थप विवरण" : "Photo, expiry & low stock alert"}
                </summary>
                <div className="grid gap-3 border-t border-border p-3 sm:grid-cols-2">
                <FormField htmlFor="product-lowStockAt" label={t("Low Stock Alert At", "कम स्टक सचेत सीमा")} error={fieldErrors["product-lowStockAt"]}>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    id="product-lowStockAt"
                    value={lowStockAt}
                    onChange={(e) => set("lowStockAt", e.target.value)}
                    placeholder="10"
                  />
                </FormField>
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
                      className="h-12 w-12 rounded-xl object-cover border border-border bg-surface-elevated shrink-0 shadow-2xs"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-ink truncate text-xs">
                        {imageUrl.split("/").pop()?.split("?")[0] || "product-image.webp"}
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingImage}
                        className="mt-0.5 text-brand-ink font-semibold hover:underline text-xs cursor-pointer"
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
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-muted/40 hover:bg-brand-soft p-2.5 transition-colors cursor-pointer text-ink-muted hover:text-ink text-center"
                  >
                    {uploadingImage ? (
                      <Loader2 className="h-4 w-4 animate-spin text-brand-ink" />
                    ) : (
                      <Camera className="h-4 w-4 text-brand-ink" />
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
            {formError && <p ref={errorRef} role="alert" tabIndex={-1} className="rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text outline-none focus-visible:ring-2 focus-visible:ring-ring">{formError}</p>}

            </div>
            <aside className="product-entry-summary">
            <section aria-label={t("Product summary", "सामानको सारांश")} className="space-y-4 rounded-2xl bg-surface-muted p-4 text-sm">
              <div className="border-b border-border pb-3">
                <p className="text-xs font-semibold text-brand-ink">{t("Product preview", "प्रत्यक्ष पूर्वावलोकन")}</p>
                <h3 className="mt-2 break-words text-lg font-bold">{name.trim() || t("Your product", "तपाईंको सामान")}</h3>
                <p className="mt-1 text-xs text-ink-muted">{t("Updates as you type. Saved when you choose Save.", "लेख्दा आफैँ बदलिन्छ। सुरक्षित गरेपछि मात्र दर्ता हुन्छ।")}</p>
              </div>
              <div><p className="text-xs text-ink-muted">{t("Stock", "स्टक")}</p><p className="font-semibold">{formatQuantity(product?.stockQuantity ?? (Number.isFinite(openingStock) ? openingStock : 0))} {baseUnit}</p></div>
              <div><p className="text-xs text-ink-muted">{t("Cost per stock unit", "प्रति एकाइ लागत")}</p><p className="font-semibold">{baseCost > 0 ? `${formatNPR(baseCost)} / ${baseUnit}` : t("Not entered", "लेखिएको छैन")}</p></div>
              <div><p className="text-xs text-ink-muted">{t("Selling price", "बिक्री मूल्य")}</p><p className="font-semibold">{formatNPR(sellingPrice)} / {sellingUnit}</p></div>
              {buyingPacks.length > 0 && <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs text-ink-muted">{t("Pack sizes", "प्याकको आकार")}</p>
                {buyingPacks.map((unit, index) => <p key={index} className="break-words font-medium">1 {unit.name} = {formatQuantity(Number(unit.factor))} {baseUnit}</p>)}
              </div>}
            </section>
            <nav aria-label={t("Product form sections", "सामान फारमका खण्डहरू")} className="mt-4 hidden space-y-1 xl:block">
              <p className="mb-2 px-3 text-xs font-semibold text-ink-muted">{t("JUMP TO", "खण्डमा जानुहोस्")}</p>
              {[["product-identity-heading", t("1 · Product details", "१ · सामानको विवरण")], ["product-stock-heading", t("2 · Stock & cost", "२ · स्टक र लागत")], ["product-prices-heading", t("3 · Selling price", "३ · बिक्री मूल्य")]].map(([heading, label]) =>
                <Button key={heading} type="button" variant="ghost" className="w-full justify-start" onClick={() => {
                  const section = document.getElementById(heading)?.closest("section");
                  section?.scrollIntoView({ block: "start" });
                  section?.querySelector<HTMLElement>("input:not([disabled]), button:not([disabled])")?.focus({ preventScroll: true });
                }}>{label}</Button>)}
            </nav>
            </aside>
            </div>
            <DialogFooter className="bulk-entry-footer grid grid-cols-2 px-4 py-3 sm:flex">
              <Button type="button" variant="outline" disabled={saving || uploadingImage} onClick={onClose} className="order-1 sm:order-none">{t("Cancel", "रद्द गर्नुहोस्")}</Button>
              {target === "new" && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={(event) => { if (event.currentTarget.form?.reportValidity()) void handleSubmit(undefined, true); }}
                  disabled={saving || uploadingImage}
                  className="order-3 col-span-2 gap-1.5 cursor-pointer sm:order-none"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{lang === "ne" ? "सुरक्षित गरी अर्को थप्नुहोस्" : "Save & Add Another"}</span>
                </Button>
              )}
              <Button type="submit" disabled={saving || uploadingImage} className="order-2 cursor-pointer sm:order-none">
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
          toast.success(t(`Barcode scanned: ${code}`, `बारकोड स्क्यान भयो: ${code}`));
        }}
      />
    </>
  );
}
