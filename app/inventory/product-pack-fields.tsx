"use client";

import { formatNPR, formatQuantity } from "@/lib/format";
import { NativeSelect } from "@/components/ui/native-select";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChoiceInput } from "@/components/ui/choice-input";
import { useLanguage } from "@/components/language";

export type PackDraft = { name: string; factor: string; usage: string; retailPrice: string; wholesalePrice: string };

export function ProductPackFields({ units, baseUnit, names, onAdd, onChange, onRemove }: {
  units: PackDraft[]; baseUnit: string; names: string[];
  onAdd: () => void; onChange: (index: number, changes: Partial<PackDraft>) => void; onRemove: (index: number) => void;
}) {
  const { t } = useLanguage();
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="font-semibold">{t("Buy in a carton, sack or box?", "कार्टन, बोरा वा बाकसमा किन्नुहुन्छ?")}</p>
        <p className="mt-1 text-xs text-ink-muted">{t("Add its size once. The shop will do the stock conversion.", "यसको आकार एकपटक लेख्नुहोस्। स्टकको हिसाब आफैँ हुन्छ।")}</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onAdd}><Plus />{t("Add buying pack", "किन्ने प्याक थप्नुहोस्")}</Button>
    </div>
    {units.map((unit, index) => <fieldset key={index} className="min-w-0 space-y-3 rounded-xl border border-border bg-surface p-3">
      <legend className="px-1 text-xs font-semibold text-ink-muted">{t(`Pack ${index + 1}`, `प्याक ${index + 1}`)}</legend>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          <label htmlFor={`product-pack-${index}`} className="text-xs font-medium">{t("Pack name", "प्याकको नाम")}</label>
          <ChoiceInput id={`product-pack-${index}`} value={unit.name} options={names} placeholder={t("e.g. Carton or Bag", "जस्तै कार्टन वा बोरा")} onChange={(name) => onChange(index, { name })} />
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={t("Remove pack", "प्याक हटाउनुहोस्")} onClick={() => onRemove(index)}><Trash2 /></Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-muted/60 p-2.5 text-sm">
        <span>{t(`1 ${unit.name || "pack"} contains`, `१ ${unit.name || "प्याक"} मा`)}</span>
        <Input type="number" inputMode="decimal" min="0.001" step="any" required value={unit.factor} className="w-24 bg-surface" data-after-choice={`product-pack-${index}`} aria-label={t(`${baseUnit} in one ${unit.name || "pack"}`, `एउटा ${unit.name || "प्याक"} मा ${baseUnit}`)} onChange={(event) => onChange(index, { factor: event.target.value })} placeholder="24" />
        <span className="font-semibold">{baseUnit}</span>
      </div>
      <label className="grid gap-1.5 text-xs font-medium">
        {t("Do you also sell this pack?", "यो प्याक बेच्नु पनि हुन्छ?")}
        <NativeSelect aria-label={t("Do you also sell this pack?", "यो प्याक बेच्नु पनि हुन्छ?")} value={unit.usage} onChange={(event) => onChange(index, { usage: event.target.value })} className="min-h-11 w-full rounded-xl border border-control-border bg-surface px-3 text-sm">
          <option value="PURCHASE">{t("No, only for buying stock", "हुँदैन, स्टक किन्न मात्र")}</option>
          <option value="">{t("Yes, use the price of the items inside", "हुन्छ, भित्रका सामानकै दरमा")}</option>
          <option value="RETAIL">{t("Yes, with a retail pack price", "हुन्छ, प्याकको खुद्रा मूल्यमा")}</option>
          <option value="WHOLESALE">{t("Yes, with a wholesale pack price", "हुन्छ, प्याकको थोक मूल्यमा")}</option>
          <option value="BOTH">{t("Yes, with retail and wholesale pack prices", "हुन्छ, प्याकको खुद्रा र थोक मूल्यमा")}</option>
        </NativeSelect>
      </label>
      {unit.name.trim() && Number(unit.factor) > 0 && Number.isFinite(Number(unit.factor)) && <p className="text-xs text-ink-muted">
        {t(`Stock conversion: 1 ${unit.name} = ${formatQuantity(Number(unit.factor))} ${baseUnit}.`, `स्टकको हिसाब: १ ${unit.name} = ${formatQuantity(Number(unit.factor))} ${baseUnit}।`)}
      </p>}
      {(unit.usage === "WHOLESALE" || unit.usage === "BOTH") && <p className="text-xs text-ink-muted">
        {t("Wholesale pack price is the total for the full pack, used when the counter is in wholesale mode.", "थोक प्याक मूल्य पूरा प्याकको जम्मा मूल्य हो। काउन्टर थोक मोडमा हुँदा यो दर लाग्छ।")}
      </p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {(unit.usage === "RETAIL" || unit.usage === "BOTH") && <label className="grid gap-1.5 text-xs font-medium">
          {t(`Selling price for 1 ${unit.name || "pack"} (Rs.)`, `१ ${unit.name || "प्याक"} को खुद्रा मूल्य (रु.)`)}
          <Input type="number" inputMode="decimal" min="0.01" step="0.01" value={unit.retailPrice} placeholder={t("Optional: use item price", "वैकल्पिक: सामानकै दर")} onChange={(event) => onChange(index, { retailPrice: event.target.value })} />
        </label>}
        {(unit.usage === "WHOLESALE" || unit.usage === "BOTH" || unit.usage === "") && <label className="grid gap-1.5 text-xs font-medium">
          {t(`Wholesale price for 1 ${unit.name || "pack"} (Rs.)`, `१ ${unit.name || "प्याक"} को थोक मूल्य (रु.)`)}
          <Input aria-label={t(`Wholesale price for 1 ${unit.name || "pack"} (Rs.)`, `१ ${unit.name || "प्याक"} को थोक मूल्य (रु.)`)} type="number" inputMode="decimal" min="0.01" step="0.01" value={unit.wholesalePrice} placeholder={t("Optional: use item price", "वैकल्पिक: सामानकै दर")} onChange={(event) => onChange(index, { wholesalePrice: event.target.value })} />
          {Number(unit.wholesalePrice) > 0 && Number(unit.factor) > 0 && Number.isFinite(Number(unit.wholesalePrice) / Number(unit.factor)) && <span className="font-normal text-ink-muted">{formatNPR(Number(unit.wholesalePrice) / Number(unit.factor))} / {baseUnit}</span>}
        </label>}
      </div>
    </fieldset>)}
  </div>;
}
