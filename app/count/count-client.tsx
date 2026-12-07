"use client";

import { HorizontalScroll } from "@/components/horizontal-scroll";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ClipboardList,
  Eraser,
  Loader2,
  Save,
  Ellipsis,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { requiresWholeQuantity } from "@/lib/selling-units";
import { newOperationId } from "@/lib/operation-id";
import { countStock, type CountLine } from "@/actions/shop-actions";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { cn, errorMessage } from "@/lib/utils";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useLanguage } from "@/components/language";
import { playScanBeep } from "@/lib/scan-sound";

type CountRow = {
  id: string;
  name: string;
  category: string;
  barcode: string | null;
  baseUnit: string;
  expected: number;
  sellingPricePerUnit: number;
  scanQuantity: number;
  scanUnit: string;
  countPack?: { name: string; factor: number };
};

function countInStockUnits(raw: string, row: CountRow): number {
  if (row.countPack && raw.includes("+")) {
    const pair = /^(\d+)\s*\+\s*(\d+(?:\.\d+)?)$/.exec(raw.trim());
    if (!pair) return NaN;
    const packs = Number(pair[1]);
    const extra = Number(pair[2]);
    if (!Number.isSafeInteger(packs) || (requiresWholeQuantity(row.baseUnit) && !Number.isSafeInteger(extra))) return NaN;
    return packs * row.countPack.factor + extra;
  }
  return Number(raw);
}

function invalidCount(value: number, row: CountRow): boolean {
  return !Number.isFinite(value) || value < 0 || !Number.isSafeInteger(Math.round(value * 100)) || Math.abs(value - round2(value)) > 1e-8 || (requiresWholeQuantity(row.baseUnit) && !Number.isSafeInteger(value));
}

export default function CountClient({ products }: { products: CountRow[] }) {
  const { t } = useLanguage();
  const router = useRouter();
  // Keyed by product id, holding the raw text so a half-typed "1" is not
  // rewritten under the shopkeeper's cursor as they type "12".
  const empty = { entries: {} as Record<string, string>, expected: {} as Record<string, number>, packSnapshots: undefined as Record<string, { name: string; factor: number }> | undefined, pending: undefined as { id: string; lines: CountLine[]; note: string } | undefined };
  const draft = useEntryDraft("stock-count", empty);
  const { entries, expected, pending, packSnapshots } = draft.value;
  const productIds = new Set(products.map(product => product.id));
  const missingIds = Object.keys(entries).filter(id => entries[id]?.trim() && !productIds.has(id));
  const changedRows = products.filter((product) => entries[product.id]?.trim() && (expected[product.id] !== product.expected ||
    (entries[product.id].includes("+") && (!product.countPack || packSnapshots?.[product.id]?.name !== product.countPack.name || packSnapshots?.[product.id]?.factor !== product.countPack.factor))));

  function setEntries(change: Record<string, string> | ((current: Record<string, string>) => Record<string, string>)) {
    draft.update((current) => {
      if (current.pending) return current;
      const next = typeof change === "function" ? change(current.entries) : change;
      return {
        ...current,
        entries: next,
        packSnapshots: Object.fromEntries(products.filter(product => next[product.id]?.includes("+") && product.countPack).map(product =>
          [product.id, current.entries[product.id]?.includes("+") ? current.packSnapshots?.[product.id] ?? { name: "", factor: 0 } : product.countPack!])),
        expected: Object.fromEntries(products.filter((product) => next[product.id]?.trim()).map((product) =>
          [product.id, current.expected[product.id] ?? product.expected])),
      };
    });
  }
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<"all" | "uncounted" | "diffs">("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [visibleLimit, setVisibleLimit] = useState(60);
  const searchRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const saving = useRef(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [countReason, setCountReason] = useState("");
  const [focusedRow, setFocusedRow] = useState<string | null>(null);
  const inputs = useRef<Map<string, HTMLInputElement>>(new Map());

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort();
  }, [products]);

  const counted = useMemo(() => {
    const rows: { row: CountRow; counted: number }[] = [];
    for (const p of products) {
      const raw = entries[p.id];
      if (raw === undefined || raw.trim() === "") continue;
      const value = countInStockUnits(raw, p);
      if (invalidCount(value, p)) continue;
      rows.push({ row: p, counted: round2(value) });
    }
    return rows;
  }, [products, entries]);

  const mismatches = counted.filter((c) => round2(c.counted - c.row.expected) !== 0);
  const countedIds = useMemo(() => new Set(counted.map(({ row }) => row.id)), [counted]);
  const mismatchIds = useMemo(() => new Set(mismatches.map((m) => m.row.id)), [mismatches]);
  const valueAtRisk = round2(
    mismatches.reduce((sum, m) => sum + (m.counted - m.row.expected) * m.row.sellingPricePerUnit, 0),
  );

  const matching = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== "all" && p.category !== selectedCategory) return false;
      if (p.id !== focusedRow) {
        if (filter === "uncounted" && countedIds.has(p.id)) return false;
        if (filter === "diffs" && !mismatchIds.has(p.id)) return false;
      }
      if (!needle) return true;
      return (
        p.name.toLowerCase().includes(needle) ||
        p.category.toLowerCase().includes(needle) ||
        (p.barcode ?? "").toLowerCase().includes(needle)
      );
    });
  }, [products, countedIds, focusedRow, term, filter, mismatchIds, selectedCategory]);

  const visible = matching.slice(0, visibleLimit);

  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    const input = inputs.current.get(pendingFocus.current);
    if (input) {
      pendingFocus.current = null;
      input.focus();
      input.select();
    }
  });

  function resetFilters() {
    setTerm("");
    setFilter("all");
    setSelectedCategory("all");
    setVisibleLimit(60);
    searchRef.current?.focus();
  }

  // Enter advances through the full filtered sheet, revealing the next batch
  // when needed so keyboard counting never stops at a rendering boundary.
  const focusNext = useCallback((fromId: string) => {
    const at = matching.findIndex((row) => row.id === fromId);
    for (let offset = 1; offset <= matching.length; offset += 1) {
      const index = (at + offset) % matching.length;
      const row = matching[index];
      if (!countedIds.has(row.id)) {
        pendingFocus.current = row.id;
        setVisibleLimit((limit) => Math.max(limit, Math.ceil((index + 1) / 60) * 60));
        const input = inputs.current.get(row.id);
        if (input) {
          pendingFocus.current = null;
          input.focus();
          input.select();
        }
        return;
      }
    }
  }, [matching, countedIds]);

  function setEntry(id: string, value: string) {
    setEntries((prev) => ({ ...prev, [id]: value }));
  }

  const recordScan = useCallback((code: string) => {
    const product = products.find((row) => row.barcode?.trim() === code);
    if (!product) return false;

    playScanBeep();
    setEntries((previous) => {
      const count = countInStockUnits(previous[product.id] ?? "", product);
      return { ...previous, [product.id]: String(Number.isFinite(count) && count >= 0 ? count + product.scanQuantity : product.scanQuantity) };
    });
    inputs.current.get(product.id)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
    toast.success(t(`Counted one ${product.scanUnit} of ${product.name}`, `${product.name} एक थपियो`));
    return true;
    // setEntries is a plain function rebuilt each render, so listing it would
    // make recordScan — and everything downstream of it — new every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, t]);

  // Keep scanner input out of quantity fields. The search box also accepts a
  // complete barcode followed by Enter, so repeated scans have a stable target.
  useEffect(() => {
    if (reviewOpen || pending || draft.saved) return;
    let buffer = "";
    let lastTime = 0;

    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || event.isComposing || event.repeat || document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') || target?.closest("input, textarea, select, [role='menu']") || target?.isContentEditable) {
        buffer = "";
        return;
      }
      const now = performance.now();
      if (now - lastTime > 120) buffer = "";
      lastTime = now;

      if (event.key === "Enter") {
        const code = buffer.trim();
        buffer = "";
        if (code.length >= 3 && recordScan(code)) event.preventDefault();
      } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        buffer += event.key;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [recordScan, reviewOpen, pending, draft.saved]);

  function acceptVisibleExpected() {
    const next: Record<string, string> = { ...entries };
    for (const p of visible) {
      if ((next[p.id] ?? "").trim() === "") next[p.id] = String(p.expected);
    }
    setEntries(next);
  }

  function clearAll() {
    if (window.confirm(t("Clear all quantities entered on this count sheet?", "यो गणना पानामा लेखिएका सबै मात्रा हटाउने?"))) {
      draft.clear(empty);
    }
  }

  function openReview() {
    if (pending || draft.saved) return;
    if (missingIds.length) {
      toast.error(t("Remove unavailable products from the count before saving.", "उपलब्ध नभएका सामान हटाएर गणना सुरक्षित गर्नुहोस्।"));
      return;
    }
    if (changedRows.length) {
      toast.error(t("Stock changed since this count started. Recount the affected products.", "गणना सुरु भएपछि स्टक बदलियो। प्रभावित सामान फेरि गन्नुहोस्।"));
      return;
    }
    const uncertain = products.filter((p) => {
      const raw = entries[p.id];
      return raw !== undefined && raw.trim() !== "" && invalidCount(countInStockUnits(raw, p), p);
    });
    if (uncertain.length > 0) {
      const invalid = uncertain[0];
      toast.error(requiresWholeQuantity(invalid.baseUnit)
        ? t(`Enter a whole number of ${invalid.baseUnit} for ${invalid.name}.`, `${invalid.name} को ${invalid.baseUnit} पूरा सङ्ख्यामा लेख्नुहोस्।`)
        : t(`${invalid.name} needs a number of zero or more.`, `${invalid.name} मा शून्य वा बढी संख्या चाहिन्छ।`));
      setTerm("");
      setFilter("all");
      setSelectedCategory("all");
      const index = products.findIndex((row) => row.id === uncertain[0].id);
      setVisibleLimit(Math.ceil((index + 1) / 60) * 60);
      pendingFocus.current = uncertain[0].id;
      const input = inputs.current.get(uncertain[0].id);
      if (input) {
        pendingFocus.current = null;
        input.focus();
        input.select();
      }
      return;
    }
    if (counted.length === 0) {
      toast.error(t("Enter at least one counted quantity first.", "पहिले कम्तीमा एक गणित मात्रा लेख्नुहोस्."));
      return;
    }
    if (counted.length > 500) {
      toast.error(t("Save up to 500 products per count. Start with a smaller section of the shop.", "एक पटकमा ५०० सम्म सामान सुरक्षित गर्नुहोस्। पसलको सानो भागबाट सुरु गर्नुहोस्।"));
      return;
    }
    setReviewOpen(true);
  }

  async function save() {
    if (saving.current || (!pending && (changedRows.length || missingIds.length)) || draft.saved) return;
    const request = pending ?? {
      id: newOperationId(),
      lines: counted.map((c) => ({ productId: c.row.id, counted: c.counted, expected: expected[c.row.id], ...(entries[c.row.id].includes("+") ? { pack: packSnapshots?.[c.row.id] } : {}) })),
      note: countReason.trim() || t(`Shop count — ${counted.length} products`, `पसल गणना — ${counted.length} सामान`),
    };
    saving.current = true;
    draft.set("pending", request);
    setSubmitting(true);
    let response: Awaited<ReturnType<typeof countStock>>;
    try {
      response = await countStock(request.lines, request.note, request.id);
    } catch (error) {
      toast.error(errorMessage(error));
      setReviewOpen(false);
      saving.current = false;
      setSubmitting(false);
      return;
    }
    saving.current = false;
    setSubmitting(false);
    if (response.ok) {
      setCountReason("");
      const changed = response.data.applied;
      toast.success(
        changed === 0
          ? t("Every count matched what was already recorded — nothing to change.", "सबै गणना दर्ता भएकै जस्तै मिले — केही फरक परेन.")
          : t(`Count saved — ${changed} product${changed === 1 ? "" : "s"} adjusted${
              response.data.unchanged > 0 ? `, ${response.data.unchanged} already correct` : ""
            }.`, `गणना सुरक्षित — ${changed} सामान मिलाइयो${response.data.unchanged > 0 ? `, ${response.data.unchanged} पहिले नै ठीक` : ""}.`),
      );
      draft.clear(empty);
      setReviewOpen(false);
      router.refresh();
    } else {
      setReviewOpen(false);
      toast.error(response.error);
      if (response.code === "STOCK_COUNT_REFUSED") draft.set("pending", undefined);
      if (response.error.startsWith("Stock changed for ")) {
        setReviewOpen(false);
        router.refresh();
      }
    }
  }

  // Ctrl/Cmd+S opens the same review as the visible button.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!submitting && !reviewOpen && !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) openReview();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const uncounted = products.length - counted.length;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={t("Stock Count", "स्टक गणना")}
        subtitle={t("Walk the shelves and type what is actually there. Only the differences are written to the ledger.", "सेल्फ हेरेर भएको मात्रा लेख्नुहोस्। फरक मात्र खातामा लेखिन्छ.")}
        icon={<ClipboardList size={22} />}
        actions={
          <>
            <Button onClick={openReview} disabled={submitting || !!pending || !!draft.saved || !Object.values(entries).some((value) => value.trim())}>
              <Save /> {t("Review count", "गणना समीक्षा")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger className="flex h-10 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring">
                <Ellipsis size={16} /> {t("Count tools", "गणना उपकरण")}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuItem onClick={acceptVisibleExpected} disabled={submitting || !!pending || !!draft.saved || !visible.some((row) => !entries[row.id]?.trim())}>
                  <CheckCircle2 /> {t("Fill visible blanks with recorded stock", "देखिएका खाली ठाउँमा दर्ता स्टक राख्नुहोस्")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={clearAll} disabled={submitting || !!pending || !!draft.saved || Object.keys(entries).length === 0}>
                  <Eraser /> {t("Clear entered quantities", "लेखिएका मात्रा हटाउनुहोस्")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      {draft.saved && <Button variant="outline" onClick={draft.resume}>{t("Continue count", "गणना जारी राख्नुहोस्")}</Button>}
      {pending && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
        <p className="text-sm">{t("Count save is pending confirmation. Retry the same count to avoid changing stock twice.", "गणना सुरक्षित भएको पुष्टि बाँकी छ। उही गणना फेरि पठाउनुहोस्।")}</p>
        <Button disabled={submitting} onClick={save}>{t("Retry count save", "गणना फेरि पठाउनुहोस्")}</Button>
      </div>}
      <fieldset disabled={!!pending || !!draft.saved || submitting} className="min-w-0 space-y-6">
      {missingIds.length > 0 && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-warning-border bg-status-warning-bg p-3">
        <p className="text-sm">{t(`${missingIds.length} counted products are no longer available.`, "गनिएका केही सामान अब उपलब्ध छैनन्।")}</p>
        <Button variant="outline" onClick={() => setEntries(Object.fromEntries(Object.entries(entries).filter(([id]) => productIds.has(id))))}>{t("Remove unavailable counts", "उपलब्ध नभएका गणना हटाउनुहोस्")}</Button>
      </div>}
      {changedRows.length > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg p-3">
          <p>{t(`Stock changed for ${changedRows.map((row) => row.name).join(", ")}. Recount these items before saving.`, "स्टक बदलिएका सामान बचत गर्नुअघि फेरि गन्नुहोस्।")}</p>
          <Button type="button" variant="outline" onClick={() => {
            const changed = new Set(changedRows.map((row) => row.id));
            setEntries(Object.fromEntries(Object.entries(entries).filter(([id]) => !changed.has(id))));
          }}>{t("Clear changed counts", "बदलिएका गणना खाली गर्नुहोस्")}</Button>
        </div>
      )}

      <p className="rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium text-ink">
        {t(`${counted.length} of ${products.length} products counted`, `${products.length} मध्ये ${counted.length} सामान गनियो`)}
      </p>

      <div className="mb-3 space-y-2.5">
        <div className="relative w-full">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            aria-label={t("Find a product to count", "गन्ने सामान खोज्नुहोस्")}
            value={term}
            onChange={(e) => { setTerm(e.target.value); setVisibleLimit(60); }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.repeat && !event.nativeEvent.isComposing && recordScan(term.trim())) {
                event.preventDefault();
                setTerm("");
              }
            }}
            placeholder={t("Find a product, category or barcode…", "सामान, वर्ग वा बारकोड खोज्नुहोस्…")}
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pb-1">
          <Chip
            type="button"
            pressed={filter === "all"}
            onClick={() => { setFilter("all"); setVisibleLimit(60); }}
            className="shrink-0 font-bold"
          >
            {t("All items", "सबै सामान")}
            <span className="ml-1 tabular-nums">
              {products.length}
            </span>
          </Chip>

          <Chip
            type="button"
            pressed={filter === "uncounted"}
            onClick={() => { setFilter("uncounted"); setVisibleLimit(60); }}
            className={cn("shrink-0 font-bold", filter !== "uncounted" && uncounted > 0 && "border-status-warning-border bg-status-warning-bg text-status-warning-text")}
          >
            {t("Uncounted", "नगनिएको")}
            <span className="ml-1 tabular-nums">
              {uncounted}
            </span>
          </Chip>

          <Chip
            type="button"
            pressed={filter === "diffs"}
            onClick={() => { setFilter("diffs"); setVisibleLimit(60); }}
            className={cn("shrink-0 font-bold", filter !== "diffs" && mismatches.length > 0 && "border-status-danger-border bg-status-danger-bg text-status-danger-text")}
          >
            {t("Differences", "फरक परेको")}
            <span className="ml-1 tabular-nums">
              {mismatches.length}
            </span>
          </Chip>
        </div>

        {categories.length > 1 && (
          <HorizontalScroll>
            <Chip
              type="button"
              pressed={selectedCategory === "all"}
              onClick={() => { setSelectedCategory("all"); setVisibleLimit(60); }}
              className="shrink-0 text-xs font-semibold"
            >
              {t("All Categories", "सबै वर्ग")}
            </Chip>
            {categories.map((cat) => (
              <Chip
                key={cat}
                type="button"
                pressed={selectedCategory === cat}
                onClick={() => { setSelectedCategory(cat); setVisibleLimit(60); }}
                className="shrink-0 text-xs font-semibold"
              >
                {cat}
              </Chip>
            ))}
          </HorizontalScroll>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={26} />}
          title={
            products.length === 0
              ? t("Nothing to count yet", "गणना गर्न केही छैन")
              : filter === "diffs" && mismatches.length === 0
                ? t("No differences found", "कुनै फरक फेला परेन")
                : filter === "uncounted" && uncounted === 0
                  ? t("All products have been counted!", "सबै सामान गनिसकियो!")
                  : t("No products match these filters", "यी फिल्टरमा सामान भेटिएन")
          }
          description={
            products.length === 0
              ? t("Receive stock first — the count sheet lists whatever is on the shelf.", "पहिले स्टक भर्नुहोस् — गणना सूचीमा सेल्फका सामान देखिन्छन्.")
              : filter !== "all" || term || selectedCategory !== "all"
                ? t("Clear your search or switch filters to view all products.", "सबै सामान हेर्न खोजी खाली गर्नुहोस् वा फिल्टर बदल्नुहोस्।")
                : t("Try a different product name or barcode.", "अर्को सामानको नाम वा बारकोड खोज्नुहोस्.")
          }
        >
          {filter !== "all" || term || selectedCategory !== "all" ? (
            <Button
              variant="outline"
              onClick={resetFilters}
            >
              {t("Show all products", "सबै सामान देखाउनुहोस्")}
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <ul aria-label={t("Stock count sheet", "स्टक गणना पाना")} className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60 bg-card">
          {visible.map((p) => {
            const raw = entries[p.id] ?? "";
            const value = raw.trim() === "" ? null : countInStockUnits(raw, p);
            const invalid = value !== null && invalidCount(value, p);
            const delta = value !== null && Number.isFinite(value) ? round2(value - p.expected) : 0;
            const touched = raw.trim() !== "";
            return (
              <li
                key={p.id}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 sm:flex sm:px-4",
                  touched && "bg-muted/30",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{p.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.category}
                    {p.barcode ? ` · ${p.barcode}` : ""}
                  </p>
                  {p.countPack && <p id={`count-pack-${p.id}`} className="mt-1 text-xs text-ink-muted">
                    {raw.includes("+") && value !== null && !invalid
                      ? t(`Counts as ${formatQuantity(value)} ${p.baseUnit}`, `${formatQuantity(value)} ${p.baseUnit}`)
                      : t(`Use 2+3 for 2 × ${p.countPack.name} and 3 ${p.baseUnit}.`, `२ ${p.countPack.name} र ३ ${p.baseUnit} का लागि 2+3 लेख्नुहोस्।`)}
                  </p>}
                </div>

                <div className="w-24 shrink-0 text-right text-xs text-muted-foreground">
                  <div>{t("system", "सिस्टम")}</div>
                  <div className="font-mono text-sm font-semibold text-foreground">
                    {formatQuantity(p.expected)} {p.baseUnit}
                  </div>
                </div>

                <Input
                  ref={(el) => {
                    if (el) inputs.current.set(p.id, el);
                    else inputs.current.delete(p.id);
                  }}
                  value={raw}
                  onFocus={() => setFocusedRow(p.id)}
                  onBlur={() => setFocusedRow((current) => current === p.id ? null : current)}
                  onChange={(e) => setEntry(p.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.repeat && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (!invalid) focusNext(p.id);
                    }
                  }}
                  inputMode={p.countPack ? "text" : "decimal"}
                  aria-describedby={p.countPack ? `count-pack-${p.id}` : undefined}
                  placeholder={t("counted", "गनिएको")}
                  aria-label={t(`Counted quantity for ${p.name}`, `${p.name} को गनिएको मात्रा`)}
                  aria-invalid={invalid}
                  className={cn(
                    "w-28 shrink-0 text-right font-mono",
                    invalid && "border-destructive focus-visible:ring-destructive",
                  )}
                />

                <div className="w-28 shrink-0 text-right">
                  {!touched ? (
                    <span className="text-xs text-muted-foreground/60">—</span>
                  ) : invalid ? (
                    <Badge variant="destructive">{t("Invalid quantity", "अमान्य मात्रा")}</Badge>
                  ) : delta === 0 ? (
                    <Badge variant="default" className="text-xs">{t("matches", "मिल्छ")}</Badge>
                  ) : (
                    <Badge
                      variant={delta < 0 ? "warning" : "destructive"}
                      className="font-mono text-xs"
                    >
                      {delta > 0 ? "+" : ""}
                      {formatQuantity(delta)}
                    </Badge>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {matching.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm text-ink-muted">
            {t(`Showing ${visible.length} of ${matching.length} products`, `${matching.length} मध्ये ${visible.length} सामान देखाइएको`)}
          </p>
          {visible.length < matching.length && (
            <Button variant="outline" onClick={() => setVisibleLimit((limit) => limit + 60)}>
              {t(`Show more products (${matching.length - visible.length} remaining)`, `थप सामान देखाउनुहोस् (${matching.length - visible.length} बाँकी)`)}
            </Button>
          )}
        </div>
      )}

      </fieldset>
      <Dialog open={reviewOpen} onOpenChange={(open) => { if (!submitting) setReviewOpen(open); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("Review stock count", "स्टक गणना समीक्षा")}</DialogTitle>
            <DialogDescription>
              {t(`${counted.length} counted · ${mismatches.length} to update · ${uncounted} left untouched`,
                `${counted.length} गनियो · ${mismatches.length} बदलिन्छ · ${uncounted} जस्ताको तस्तै`)}
            </DialogDescription>
          </DialogHeader>
          {mismatches.length > 0 ? (
            <>
              <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {mismatches.map(({ row, counted: quantity }) => (
                  <li key={row.id} className="flex flex-wrap justify-between gap-2 p-2.5 text-sm">
                    <span className="font-semibold">{row.name}</span>
                    <span className="text-ink-muted">{formatQuantity(row.expected)} → {formatQuantity(quantity)} {row.baseUnit}</span>
                  </li>
                ))}
              </ul>
              {valueAtRisk !== 0 && <p className="text-sm text-ink-muted">{t("Change at selling prices", "बिक्री मूल्यमा फरक")} · {formatNPR(valueAtRisk)}</p>}
            </>
          ) : (
            <p className="text-sm text-ink-muted">{t("All entered counts match recorded stock.", "लेखिएका सबै मात्रा दर्ता स्टकसँग मिल्छन्।")}</p>
          )}
          {mismatches.length > 0 && <label className="grid gap-1.5 text-sm font-medium">
            {t("Reason for the difference (optional)", "फरकको कारण (ऐच्छिक)")}
            <select disabled={submitting || !!pending} value={countReason} onChange={(event) => setCountReason(event.target.value)} className="min-h-11 w-full rounded-lg border border-control-border bg-surface px-3 text-sm">
              <option value="">{t("Stock count", "स्टक गणना")}</option>
              <option value="Small sales handled outside the app">{t("Small sales handled outside the app", "एप बाहिर भएका साना बिक्री")}</option>
              <option value="Damaged or missing stock">{t("Damaged or missing stock", "बिग्रेको वा हराएको स्टक")}</option>
            </select>
          </label>}
          <DialogFooter>
            <Button variant="outline" disabled={submitting} onClick={() => setReviewOpen(false)}>{t("Keep counting", "गणना जारी राख्नुहोस्")}</Button>
            <Button disabled={submitting} onClick={save}>
              {submitting && <Loader2 className="animate-spin" />}
              {pending ? t("Retry count save", "गणना फेरि पठाउनुहोस्") : t("Save count", "गणना सुरक्षित")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
