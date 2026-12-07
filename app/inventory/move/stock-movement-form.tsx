"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, Plus, Trash2 } from "lucide-react";
import { useLanguage } from "@/components/language";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { saveStockMovement } from "@/actions/stock-movement-actions";
import type { StockMovementKind, StockMovementInput } from "@/lib/stock-movement";
import { newOperationId } from "@/lib/operation-id";
import { formatQuantity } from "@/lib/format";
import { useEntryDraft } from "@/hooks/use-entry-draft";

type Product = { id: string; name: string; barcode: string | null; baseUnit: string; stockQuantity: number; units: { name: string; factor: number }[] };
type Line = { id: number; productId: string; unitName: string; quantity: string };
export default function StockMovementForm({ products, initialKind, initialProduct }: { products: Product[]; initialKind: StockMovementKind; initialProduct?: string }) {
  const { t } = useLanguage();
  const router = useRouter();
  const initial = { kind: initialKind, note: "", lines: initialProduct ? [{ id: 1, productId: initialProduct, unitName: products.find(p => p.id === initialProduct)!.baseUnit, quantity: "" }] : [] as Line[], pending: null as { payload: string; id: string } | null };
  const draft = useEntryDraft("physical-stock-movement", initial);
  const { kind, note, lines, pending } = draft.value;
  const setKind = (kind: StockMovementKind) => draft.set("kind", kind);
  const setNote = (note: string) => draft.set("note", note);
  const setLines = (change: (old: Line[]) => Line[]) => draft.set("lines", change);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const saving = useRef(false);
  const matches = query.trim() ? products.filter(p => p.name.toLowerCase().includes(query.trim().toLowerCase()) || p.barcode === query.trim()).slice(0, 15) : [];
  function add(product: Product) {
    if (lines.length >= 50 || busy || saved || pending) return;
    setLines(old => [...old, { id: Math.max(0, ...old.map(l => l.id)) + 1, productId: product.id, unitName: product.baseUnit, quantity: "" }]);
    setQuery("");
  }
  function update(id: number, change: Partial<Line>) {
    setLines(old => old.map(line => line.id === id ? { ...line, ...change } : line));
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current || saved || (!lines.length && !pending) || draft.saved) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const items = pending ? null : lines.map(line => {
        const product = products.find(p => p.id === line.productId);
        if (!product) throw new Error("Remove unavailable products before saving.");
        return { productId: line.productId, unitName: line.unitName, quantity: Number(line.quantity), factor: line.unitName === product.baseUnit ? 1 : product.units.find(u => u.name === line.unitName)!.factor };
      });
      const attempt = pending ?? { payload: JSON.stringify([kind, note, items]), id: newOperationId() };
      const [savedKind, savedNote, savedItems] = JSON.parse(attempt.payload) as [StockMovementKind, string, StockMovementInput["lines"]];
      draft.set("pending", attempt);
      const input: StockMovementInput = { operationId: attempt.id, kind: savedKind, note: savedNote, lines: savedItems };
      const result = await saveStockMovement(input);
      if (!result.ok) { setError(result.error); if (result.code === "STOCK_MOVEMENT_REFUSED") draft.set("pending", null); return; }
      setSaved(true);
      draft.clear({ ...initial, kind: savedKind, lines: [] });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not confirm the save. Retry the same movement.", "दर्ता पुष्टि भएन। फेरि प्रयास गर्नुहोस्।"));
    } finally { saving.current = false; setBusy(false); }
  }
  const locked = busy || saved || pending !== null || draft.saved !== null;
  return <>
    <PageHeader title={t("Stock movement", "स्टक दाखिला तथा निकासा")} subtitle={t("Record physical quantities without a purchase or sales bill.", "बिल नबनाई सामानको मात्रा दर्ता गर्नुहोस्।")} icon={<ArrowDownToLine size={22}/>} actions={<Link href="/inventory" className="text-sm font-medium text-brand-ink">{t("Back to stock", "स्टकमा फर्कनुहोस्")}</Link>}/>
    <form onSubmit={submit} className="mx-auto max-w-4xl space-y-5">
      {draft.saved && <div className="flex flex-wrap items-center gap-3 border-b border-border pb-3"><p className="text-sm">{t("You have an unfinished stock movement.", "अधुरो स्टक दर्ता छ।")}</p><Button type="button" variant="outline" onClick={draft.resume}>{t("Resume draft", "मस्यौदा खोल्नुहोस्")}</Button>{!draft.saved.pending && <Button type="button" variant="ghost" onClick={() => draft.clear(initial)}>{t("Start fresh", "नयाँ सुरु गर्नुहोस्")}</Button>}</div>}
      {pending && <p role="status" className="text-sm text-ink-muted">{t("A save is pending confirmation. Retry to check it safely.", "दर्ता पुष्टि हुन बाँकी छ। फेरि प्रयास गर्नुहोस्।")}</p>}
      <fieldset disabled={locked} className="space-y-4">
        <div className="space-y-1">
          <label htmlFor="movement-kind" className="text-sm font-medium">{t("Movement type", "कारोबारको प्रकार")}</label>
          <NativeSelect id="movement-kind" value={kind} onChange={e => setKind(e.target.value as StockMovementKind)}>
            <option value="STOCK_IN">{t("Stock in", "स्टक दाखिला")}</option>
            <option value="STOCK_OUT">{t("Stock out", "स्टक निकासा")}</option>
            <option value="DAMAGE">{t("Damaged goods", "नोक्सानी")}</option>
            <option value="EXPIRED">{t("Expired goods", "म्याद सकिएको")}</option>
          </NativeSelect>
          {kind === "STOCK_IN" && <p className="text-sm text-ink-muted">{t("No purchase cost is recorded. Existing cost prices stay unchanged; stock valuation is an estimate.", "खरिद लागत दर्ता हुँदैन। पुरानो लागत यथावत् रहन्छ; मूल्यांकन अनुमानित हुन्छ।")}</p>}
        </div>
        <div className="space-y-2">
          <label htmlFor="movement-search" className="text-sm font-medium">{t("Find or scan a product", "सामान खोज्नुहोस् वा स्क्यान गर्नुहोस्")}</label>
          <Input id="movement-search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => {
            if (e.key === "Enter") { e.preventDefault(); const product = products.find(p => p.barcode && p.barcode === query.trim()) ?? (matches.length === 1 ? matches[0] : undefined); if (product) add(product); }
          }} placeholder={t("Product name or barcode", "सामानको नाम वा बारकोड")}/>
          {query.trim() && <div className="divide-y divide-border rounded-control border border-border">
            {matches.map(product => <button key={product.id} type="button" onClick={() => add(product)} className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left text-sm hover:bg-surface-muted"><span>{product.name} <span className="text-ink-muted">· {formatQuantity(product.stockQuantity)} {product.baseUnit}</span></span><Plus size={16}/></button>)}
            {!matches.length && <p className="p-3 text-sm text-ink-muted">{t("No matching product.", "सामान भेटिएन।")}</p>}
          </div>}
        </div>
        <div className="divide-y divide-border border-y border-border">
          {!lines.length && <p className="py-6 text-sm text-ink-muted">{t("Search for a product to begin.", "सुरु गर्न सामान खोज्नुहोस्।")}</p>}
          {lines.map(line => {
            const p = products.find(product => product.id === line.productId);
            if (!p) return <div key={line.id} className="flex items-center justify-between py-3"><p className="text-sm">{t("Product no longer exists.", "सामान उपलब्ध छैन।")}</p><Button type="button" variant="ghost" onClick={() => setLines(old => old.filter(l => l.id !== line.id))}>{t("Remove", "हटाउनुहोस्")}</Button></div>;
            const factor = line.unitName === p.baseUnit ? 1 : p.units.find(u => u.name === line.unitName)?.factor ?? 1;
            return <div key={line.id} className="grid grid-cols-[1fr_auto] gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_120px_140px_auto] sm:items-center">
              <div className="font-medium text-sm">{p.name}<p className="text-xs font-normal text-ink-muted">{t("On hand", "मौज्दात")}: {formatQuantity(p.stockQuantity)} {p.baseUnit}</p></div>
              <Button type="button" variant="ghost" size="icon" className="col-start-2 row-start-1 sm:col-start-4" aria-label={t("Remove item", "हटाउनुहोस्")} onClick={() => setLines(old => old.filter(l => l.id !== line.id))}><Trash2 size={16}/></Button>
              <Input aria-label={`${p.name} quantity`} type="number" min="0.01" step="any" required value={line.quantity} onChange={e => update(line.id,{quantity:e.target.value})} placeholder={t("Quantity","मात्रा")} className="sm:col-start-2 sm:row-start-1"/>
              <NativeSelect aria-label={`${p.name} unit`} value={line.unitName} onChange={e => update(line.id,{unitName:e.target.value})} className="sm:col-start-3 sm:row-start-1">
                <option value={p.baseUnit}>{p.baseUnit}</option>{p.units.map(u => <option key={u.name} value={u.name}>{u.name}</option>)}
              </NativeSelect>
              {factor !== 1 && line.quantity && <p className="col-span-full text-xs text-ink-muted">{formatQuantity(Number(line.quantity)*factor)} {p.baseUnit}</p>}
            </div>;
          })}
        </div>
        <div className="space-y-1"><label htmlFor="movement-note" className="text-sm font-medium">{t("Reason / note", "कारण / नोट")}</label><Input id="movement-note" value={note} required={kind !== "STOCK_IN"} maxLength={500} onChange={e => setNote(e.target.value)}/></div>
      </fieldset>
      {error && <p role="alert" className="text-sm text-status-danger-text">{error}</p>}
      {saved ? <div role="status" className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-status-success-text">{t("Stock movement saved.", "स्टक दर्ता भयो।")}</p><div className="flex flex-wrap items-center gap-3"><Link href="/inventory/history" className="text-sm font-medium text-brand-ink">{t("View history", "इतिहास हेर्नुहोस्")}</Link><Button type="button" variant="outline" onClick={() => { setSaved(false); draft.clear({ ...initial, lines: [] }); }}>{t("New movement", "नयाँ दर्ता")}</Button></div></div> : <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-ink-muted">{lines.length} / 50 {t("lines", "सामान")}</p><Button type="submit" disabled={busy || (!lines.length && !pending) || !!draft.saved}>{busy ? t("Saving…", "दर्ता हुँदैछ…") : t("Save movement", "दर्ता गर्नुहोस्")}</Button></div>}
      {saved && kind === "STOCK_IN" && <p className="text-sm text-ink-muted">{t("Already received the goods? If the purchase invoice arrives later, use File existing bill on the Purchase bills page to avoid adding stock twice.", "सामान दाखिला भइसकेको छ भने पछि बिल आउँदा स्टक नबदली बिल राख्नुहोस्।")} <Link href="/bills" className="font-medium text-brand-ink">{t("Purchase bills", "खरिद बिल")}</Link></p>}
    </form>
  </>;
}
