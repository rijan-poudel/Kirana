"use client";

import { NativeSelect } from "@/components/ui/native-select";

import { catalogSellingRate, packUse, preferredSellingUnit } from "@/lib/selling-units";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, Check, Droplets, Loader2, Package, Plus, Scale } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { DEFAULT_LOW_STOCK_AT, PACK_NAMES } from "@/lib/constants";
import { parseInputNumber } from "@/components/form-field";
import type { ProductCardData, ProductInput, SellAs } from "@/lib/types";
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
  const { lang, t } = useLanguage();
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
  const draft = useEntryDraft<typeof initial & { stockEntry?: StockEntry; costEntry?: PurchaseCostEntry }>(`product:${product?.id ?? "new"}`, initial);
  const { name, category, barcode, baseUnit, retailPrice, wholesalePrice, costPrice, stockQuantity, lowStockAt, sellAs, units, expiryDate, imageUrl } = draft.value;
  function set<K extends keyof typeof initial>(key: K, value: (typeof initial)[K]) {
    draft.update((current) => ({ ...current, [key]: value }));
  }
  const [uploadingImage, setUploadingImage] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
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
  const saleMode = sellAs === "WHOLESALE" ? "wholesale" : "retail";
  const previewProduct = { baseUnit, retailPrice: Number(retailPrice) || 0,
    wholesalePrice: Number(wholesalePrice) || Number(retailPrice) || 0,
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
    set("units", [...units, { name: "", factor: "", usage: "PURCHASE", wholesalePrice: "", retailPrice: "" }]);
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
    } catch (err: any) {
      setFormError(err.message || "Failed to upload image");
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
      setFormError(lang === "ne" ? "सामानको नाम आवश्यक छ।" : "Product name is required.");
      return;
    }

    const rPrice = retailPrice.trim() ? parseInputNumber(retailPrice) : { value: 0 };
    if ("error" in rPrice) {
      setFormError(rPrice.error);
      return;
    }

    const wPrice = wholesalePrice.trim()
      ? parseInputNumber(wholesalePrice)
      : sellAs === "RETAIL" || units.some((unit) => unit.usage === "WHOLESALE" || unit.usage === "BOTH") ? { value: 0 } : rPrice;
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

      draft.clear(addAnother ? { ...initial, category, baseUnit, sellAs } : initial);
      onSaved();
      if (addAnother) nameInputRef.current?.focus();
      else onClose();
    } catch (err: any) {
      setFormError(err.message || "Failed to save product");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open={Boolean(target)} onOpenChange={(open) => { if (!open && !saving && !uploadingImage) onClose(); }}>
        <DialogContent glance="workspace" className="product-entry-dialog">
          <form onSubmit={handleSubmit} className="product-entry-workspace" onInvalidCapture={(event) => {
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
                  : "Choose how it is sold, enter stock as you buy it, then set the selling price."}
              </DialogDescription>
            </DialogHeader>

            <div className="product-entry-body">
            <div className="product-entry-fields">
            {draft.saved && <Button type="button" variant="outline" className="mb-4" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
            <fieldset disabled={saving} className="min-w-0 space-y-6 text-sm">
              <section className="space-y-4" aria-labelledby="product-identity-heading">
                <div><p className="text-xs font-semibold text-brand-ink">{t("1 · THE PRODUCT", "१ · सामान")}</p><h3 id="product-identity-heading" className="mt-1 text-base font-bold">{t("What do you sell?", "के बेच्नुहुन्छ?")}</h3></div>
                <div className="space-y-1.5">
                  <label htmlFor="product-name-input" className="font-medium">{t("Product Name *", "सामानको नाम *")}</label>
                  <Input ref={nameInputRef} id="product-name-input" required autoFocus value={name} onChange={(event) => set("name", event.target.value)} placeholder={stockKind === "weight" ? t("e.g. Loose Mansuli rice", "जस्तै खुला मन्सुली चामल") : stockKind === "volume" ? t("e.g. Mustard oil (loose)", "जस्तै खुला तोरीको तेल") : t("e.g. Wai Wai 75 g packet", "जस्तै वाई वाई ७५ ग्राम प्याकेट")} />
                </div>
                <div role="group" aria-label={t("How the product is sold", "सामान कसरी बेचिन्छ")} className="grid grid-cols-3 gap-2">
                  {[
                    { kind: "item", unit: "pcs", title: t("By item", "गोटामा"), hint: t("Packets, bottles, pieces", "प्याकेट, बोतल, गोटा"), Icon: Package },
                    { kind: "weight", unit: "kg", title: t("By weight", "तौलमा"), hint: t("Loose rice, dal, meat", "खुला चामल, दाल, मासु"), Icon: Scale },
                    { kind: "volume", unit: "liter", title: t("By volume", "लिटरमा"), hint: t("Loose oil, milk", "खुला तेल, दूध"), Icon: Droplets },
                  ].map(({ kind, unit, title, hint, Icon }) => <button key={kind} type="button" aria-pressed={stockKind === kind} disabled={Boolean(product)} onClick={() => { if (stockKind !== kind) changeBaseUnit(unit); }} className="flex min-h-24 flex-col items-start gap-1 rounded-xl border border-border bg-surface p-2.5 text-left hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-brand aria-pressed:bg-brand-soft disabled:cursor-default sm:p-3">
                    <span className="mb-1 flex w-full items-center justify-between"><Icon className="size-4 text-brand-ink" />{stockKind === kind && <Check className="size-4 text-brand-ink" />}</span><span className="font-semibold">{title}</span><span className="text-xs leading-snug text-ink-muted">{hint}</span>
                  </button>)}
                </div>
                <div className="max-w-xs space-y-1.5">
                  <label htmlFor="product-base-unit" className="text-xs font-medium">{t("Count stock in", "स्टक गन्ने एकाइ")}</label>
                  {stockKind === "item" ? <ChoiceInput id="product-base-unit" disabled={Boolean(product)} value={baseUnit} onChange={changeBaseUnit} options={[...new Set(["pcs", "packet", "bottle", "bag", "tray", ...existingUnits.filter((unit) => !["kg", "liter"].includes(unit))])]} /> : <Input id="product-base-unit" readOnly value={baseUnit} className="bg-surface-muted/50" />}
                </div>
                <p className="rounded-xl bg-surface-muted/60 p-3 text-xs leading-relaxed text-ink-muted">{stockKind === "item"
                  ? t("A sealed 500 g packet counts as 1 item. Keep different packet sizes as separate products, with the size in the name.", "बन्द ५०० ग्रामको प्याकेट पनि १ सामान हो। फरक आकारका प्याकेटलाई नाममा आकार लेखेर छुट्टाछुट्टै सामान राख्नुहोस्।")
                  : stockKind === "weight" ? t("Track loose stock in kg. A 25 kg sack is a buying pack; selling 250 g uses 0.25 kg from the same stock.", "खुला सामानको स्टक किलोमा राख्नुहोस्। २५ किलोको बोरा किन्ने प्याक हो; २५० ग्राम बेच्दा यही स्टकबाट ०.२५ किलो घट्छ।")
                  : t("Track loose liquid in liters. A drum is a buying pack; selling 500 ml uses 0.5 liter from the same stock.", "खुला तरलको स्टक लिटरमा राख्नुहोस्। ड्रम किन्ने प्याक हो; ५०० मिलिलिटर बेच्दा यही स्टकबाट ०.५ लिटर घट्छ।")}</p>
                {product && <p className="text-xs text-ink-muted">{t(`This product keeps its stock unit (${baseUnit}) so existing stock and bills stay consistent.`, `पुरानो स्टक र बिलको हिसाब मिलाउन यो सामानको एकाइ (${baseUnit}) उही राखिन्छ।`)}</p>}
              </section>

              <section className="space-y-4 border-t border-border pt-5" aria-labelledby="product-stock-heading">
                <div><p className="text-xs font-semibold text-brand-ink">{t("2 · BUYING & STOCK", "२ · खरिद र स्टक")}</p><h3 id="product-stock-heading" className="mt-1 text-base font-bold">{t("How does it arrive at the shop?", "पसलमा कसरी आउँछ?")}</h3></div>
                <ProductPackFields units={units} baseUnit={baseUnit} names={[...new Set([...PACK_NAMES, "Sack", "Drum", ...existingPacks])]} onAdd={addUnitRow} onChange={changePack} onRemove={removeUnitRow} />
                {product ? <div className="rounded-xl border border-border p-3"><p className="font-semibold">{t("Current stock", "हालको स्टक")}: {formatQuantity(product.stockQuantity)} {baseUnit}</p><p className="mt-1 text-xs text-ink-muted">{t("Use Receive stock for a purchase, or Count stock to correct the shelf quantity. Editing a product does not change stock.", "किनेको सामानका लागि Receive stock वा गनेर मिलाउन Count stock प्रयोग गर्नुहोस्। विवरण सम्पादन गर्दा स्टक बदलिँदैन।")}</p></div> : <div className="space-y-3 rounded-xl border border-border p-3">
                  <p className="font-semibold">{t("How much do you have right now?", "अहिले कति स्टक छ?")}</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {buyingPacks.length > 0 && <label className="grid gap-1.5 text-xs font-medium">{t("Enter current stock as", "स्टक यो एकाइमा लेख्नुहोस्")}
                      <NativeSelect aria-label={t("Enter current stock as", "स्टक यो एकाइमा लेख्नुहोस्")} value={stockUnit.name} className="min-h-11 rounded-xl border border-control-border bg-surface px-3 text-sm" onChange={(event) => draft.update((current) => ({ ...current, stockEntry: stockEntryInUnit(openingStock, entryUnit(baseUnit, units, event.target.value), baseUnit) }))}>
                        <option value={baseUnit}>{baseUnit}</option>{buyingPacks.map((unit, index) => <option key={index} value={unit.name}>{unit.name} ({unit.factor} {baseUnit})</option>)}
                      </NativeSelect>
                    </label>}
                    <label className="grid gap-1.5 text-xs font-medium">{t(`Number of ${stockUnit.name}`, `${stockUnit.name} को सङ्ख्या`)}
                      <Input id="product-stockQuantity" type="number" inputMode="decimal" min="0" step={stockUnit.name === baseUnit ? "any" : "1"} value={stockEntry.quantity} onChange={(event) => draft.update((current) => ({ ...current, stockEntry: { ...stockEntry, quantity: event.target.value } }))} />
                    </label>
                    {stockUnit.name !== baseUnit && <label className="grid gap-1.5 text-xs font-medium">{t(`Extra loose ${baseUnit}`, `थप खुला ${baseUnit}`)}
                      <Input type="number" inputMode="decimal" min="0" step="any" value={stockEntry.loose} onChange={(event) => draft.update((current) => ({ ...current, stockEntry: { ...stockEntry, loose: event.target.value } }))} />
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
                  <label className="grid content-start gap-1.5 text-xs font-medium">{t(`Cost of 1 ${costUnit.name} (Rs.)`, `१ ${costUnit.name} को लागत (रु.)`)}
                    <Input id="product-costPrice" aria-label={t(`Cost of 1 ${costUnit.name} (Rs.)`, `१ ${costUnit.name} को लागत (रु.)`)} type="number" inputMode="decimal" min="0" step="any" value={purchaseCost} placeholder={t("Optional", "वैकल्पिक")} onChange={(event) => draft.update((current) => ({ ...current, costEntry: { unit: costUnit.name, amount: event.target.value } }))} />
                    {costUnit.name !== baseUnit && baseCost > 0 && <span className="font-normal text-ink-muted">{t("Calculated cost", "हिसाब गरिएको लागत")}: {formatNPR(baseCost)} / {baseUnit}</span>}
                  </label>
                </div>
              </section>

              <section className="space-y-4 border-t border-border pt-5" aria-labelledby="product-prices-heading">
                <div><p className="text-xs font-semibold text-brand-ink">{t("3 · SELLING", "३ · बिक्री")}</p><h3 id="product-prices-heading" className="mt-1 text-base font-bold">{t("What do customers pay?", "ग्राहकले कति तिर्छन्?")}</h3></div>
                <label className="grid max-w-sm gap-1.5 font-medium">{t(`Selling price for 1 ${baseUnit} (Rs.)`, `१ ${baseUnit} को बिक्री मूल्य (रु.)`)}
                  <Input id="product-retailPrice" aria-label={t(`Selling price for 1 ${baseUnit} (Rs.)`, `१ ${baseUnit} को बिक्री मूल्य (रु.)`)} type="number" inputMode="decimal" min="0" step="any" required={!hasSellingPackPrice} value={saleMode === "wholesale" ? wholesalePrice : retailPrice} onChange={(event) => set(saleMode === "wholesale" ? "wholesalePrice" : "retailPrice", event.target.value)} placeholder="0.00" className="h-12 text-lg font-semibold" />
                  {hasSellingPackPrice && <span className="text-xs font-normal text-ink-muted">{t("Leave this empty if you only sell the full packs priced above.", "माथि मूल्य राखिएका पूरा प्याक मात्र बेच्ने भए यो खाली छोड्नुहोस्।")}</span>}
                </label>
                <details className="rounded-xl border border-border" open={product && (product.sellAs === "WHOLESALE" || product.wholesalePrice !== product.retailPrice) ? true : undefined}>
                  <summary className="cursor-pointer px-3 py-3 font-medium">{t("Wholesale & selling options", "थोक र बिक्री विकल्प")}</summary>
                  <div className="grid gap-3 border-t border-border p-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><label htmlFor="product-sellAs" className="text-xs font-medium">{t("Sell As", "बिक्री प्रकार")}</label>
                      <Select value={sellAs} items={{ BOTH: t("Retail and wholesale", "खुद्रा र थोक"), RETAIL: t("Retail only", "खुद्रा मात्र"), WHOLESALE: t("Wholesale only", "थोक मात्र") }} onValueChange={(value) => { if (value) set("sellAs", value); }}>
                        <SelectTrigger id="product-sellAs" className="h-11 w-full rounded-xl bg-surface"><SelectValue /></SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}><SelectItem value="BOTH">{t("Retail and wholesale", "खुद्रा र थोक")}</SelectItem><SelectItem value="RETAIL">{t("Retail only", "खुद्रा मात्र")}</SelectItem><SelectItem value="WHOLESALE">{t("Wholesale only", "थोक मात्र")}</SelectItem></SelectContent>
                      </Select>
                    </div>
                    <label className="grid content-start gap-1.5 text-xs font-medium">{t(`Wholesale price for 1 ${baseUnit} (Rs.)`, `१ ${baseUnit} को थोक मूल्य (रु.)`)}<Input id="product-wholesalePrice" type="number" inputMode="decimal" min="0" step="any" value={wholesalePrice} onChange={(event) => set("wholesalePrice", event.target.value)} placeholder={t("Same as selling price", "बिक्री मूल्य जस्तै")} /></label>
                  </div>
                </details>
              </section>

              <details className="rounded-xl border border-border">
                <summary className="cursor-pointer px-3 py-3 font-medium">{t("Category & barcode", "वर्ग र बारकोड")}</summary>
                <div className="grid gap-3 border-t border-border p-3 sm:grid-cols-2">
                  <div className="space-y-1.5"><label htmlFor="product-category" className="text-xs font-medium">{t("Category", "वर्ग")}</label><ChoiceInput id="product-category" value={category} onChange={(value) => set("category", value)} options={existingCategories} /></div>
                  <div className="space-y-1.5"><label htmlFor="product-barcode" className="text-xs font-medium">{t("Barcode", "बारकोड")}</label><div className="relative"><Input id="product-barcode" value={barcode} onChange={(event) => set("barcode", event.target.value)} placeholder={t("Scan or type", "स्क्यान वा टाइप गर्नुहोस्")} className="pr-10" /><button type="button" onClick={() => setScanOpen(true)} aria-label={t("Scan barcode with camera", "क्यामेराबाट बारकोड स्क्यान")} className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-surface-muted"><Camera className="size-4" /></button></div></div>
                </div>
              </details>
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
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-muted/40 hover:bg-surface-muted/70 p-2.5 transition-colors cursor-pointer text-ink-muted hover:text-ink text-center"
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
            <section aria-label={t("Product summary", "सामानको सारांश")} className="space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4 text-sm">
              <div className="border-b border-border pb-3">
                <p className="text-xs font-semibold text-brand-ink">{t("LIVE PREVIEW", "प्रत्यक्ष पूर्वावलोकन")}</p>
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
          toast.success(`Barcode scanned: ${code}`);
        }}
      />
    </>
  );
}
