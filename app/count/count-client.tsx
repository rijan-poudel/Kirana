"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Eraser,
  Loader2,
  Save,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { InventorySubNav } from "@/components/sub-nav";
import { StatCard } from "@/components/stat-card";
import { Amount } from "@/components/ui/amount";
import { countStock } from "@/actions/shop-actions";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { playScanBeep } from "@/lib/scan-sound";

type CountRow = {
  id: string;
  name: string;
  category: string;
  barcode: string | null;
  baseUnit: string;
  expected: number;
  retailPrice: number;
};

export default function CountClient({ products }: { products: CountRow[] }) {
  const { t } = useLanguage();
  const router = useRouter();
  // Keyed by product id, holding the raw text so a half-typed "1" is not
  // rewritten under the shopkeeper's cursor as they type "12".
  const [entries, setEntries] = useState<Record<string, string>>({});
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<"all" | "uncounted" | "diffs">("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [submitting, setSubmitting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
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
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) continue;
      rows.push({ row: p, counted: round2(value) });
    }
    return rows;
  }, [products, entries]);

  const mismatches = counted.filter((c) => round2(c.counted - c.row.expected) !== 0);
  const mismatchIds = useMemo(() => new Set(mismatches.map((m) => m.row.id)), [mismatches]);
  const valueAtRisk = round2(
    mismatches.reduce((sum, m) => sum + (m.counted - m.row.expected) * m.row.retailPrice, 0),
  );

  const visible = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== "all" && p.category !== selectedCategory) return false;
      const isCounted = entries[p.id] !== undefined && entries[p.id].trim() !== "";
      if (filter === "uncounted" && isCounted) return false;
      if (filter === "diffs" && !mismatchIds.has(p.id)) return false;
      if (!needle) return true;
      return (
        p.name.toLowerCase().includes(needle) ||
        p.category.toLowerCase().includes(needle) ||
        (p.barcode ?? "").toLowerCase().includes(needle)
      );
    });
  }, [products, entries, term, filter, mismatchIds, selectedCategory]);

  // A barcode scanner types fast and ends with Enter, so Enter means "next
  // uncounted product" — that is what makes the walk fast.
  const focusNext = useCallback(
    (fromId: string) => {
      const order = visible.map((p) => p.id);
      const at = order.indexOf(fromId);
      for (let i = at + 1; i < order.length; i += 1) {
        const id = order[i];
        if ((entries[id] ?? "").trim() === "") {
          inputs.current.get(id)?.focus();
          inputs.current.get(id)?.select();
          return;
        }
      }
      for (let i = 0; i <= at; i += 1) {
        const id = order[i];
        if ((entries[id] ?? "").trim() === "") {
          inputs.current.get(id)?.focus();
          inputs.current.get(id)?.select();
          return;
        }
      }
    },
    [visible, entries],
  );

  function setEntry(id: string, value: string) {
    setEntries((prev) => ({ ...prev, [id]: value }));
  }

  // Barcode scanner integration for walking shelf count
  useEffect(() => {
    let buffer = "";
    let lastTime = 0;

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput = !!target?.closest("input, textarea, select");

      const now = performance.now();
      if (now - lastTime > 120) {
        buffer = "";
      }
      lastTime = now;

      if (e.key === "Enter") {
        const code = buffer.trim();
        buffer = "";
        if (code.length >= 3) {
          const match = products.find((p) => p.barcode && p.barcode.trim() === code);
          if (match) {
            e.preventDefault();
            playScanBeep();
            setEntries((prev) => {
              const current = prev[match.id] ? Number(prev[match.id]) : 0;
              const nextVal = Number.isFinite(current) ? current + 1 : 1;
              return { ...prev, [match.id]: String(nextVal) };
            });
            const el = inputs.current.get(match.id);
            if (el) {
              el.focus();
              el.scrollIntoView({ behavior: "smooth", block: "center" });
            }
            toast.success(t(`Scanned: ${match.name}`, `स्क्यान भयो: ${match.name}`));
          } else if (!isInput) {
            toast.warning(t(`Unknown barcode: ${code}`, `अज्ञात बारकोड: ${code}`));
          }
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [products, t]);

  /** Fills the sheet with what the system believes, so only real variances
   *  need typing — the usual case on a shelf that has not moved. */
  function acceptAllExpected() {
    const next: Record<string, string> = { ...entries };
    for (const p of products) {
      if ((next[p.id] ?? "").trim() === "") next[p.id] = String(p.expected);
    }
    setEntries(next);
  }

  function clearAll() {
    // One tap used to erase a whole shelf walk with no way back — demand a
    // second confirming tap, like the two-step deletes elsewhere.
    if (Object.keys(entries).length === 0) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setEntries({});
    setConfirmClear(false);
  }

  async function save() {
    if (counted.length === 0) {
      toast.error(t("Enter at least one counted quantity first.", "पहिले कम्तीमा एक गणित मात्रा लेख्नुहोस्."));
      return;
    }
    const uncertain = products.filter((p) => {
      const raw = entries[p.id];
      return raw !== undefined && raw.trim() !== "" && (!Number.isFinite(Number(raw)) || Number(raw) < 0);
    });
    if (uncertain.length > 0) {
      toast.error(t(`${uncertain[0].name} needs a number of zero or more.`, `${uncertain[0].name} मा शून्य वा बढी संख्या चाहिन्छ.`));
      inputs.current.get(uncertain[0].id)?.focus();
      return;
    }
    setSubmitting(true);
    let response: Awaited<ReturnType<typeof countStock>>;
    try {
      response = await countStock(
        counted.map((c) => ({ productId: c.row.id, counted: c.counted })),
        t(`Shop count — ${counted.length} product${counted.length === 1 ? "" : "s"}`, `पसल गणना — ${counted.length} सामान`),
      );
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    if (response.ok) {
      const changed = response.data.applied;
      toast.success(
        changed === 0
          ? t("Every count matched what was already recorded — nothing to change.", "सबै गणना दर्ता भएकै जस्तै मिले — केही फरक परेन.")
          : t(`Count saved — ${changed} product${changed === 1 ? "" : "s"} adjusted${
              response.data.unchanged > 0 ? `, ${response.data.unchanged} already correct` : ""
            }.`, `गणना सुरक्षित — ${changed} सामान मिलाइयो${response.data.unchanged > 0 ? `, ${response.data.unchanged} पहिले नै ठीक` : ""}.`),
      );
      setEntries({});
      router.refresh();
    } else {
      toast.error(response.error);
    }
  }

  // Ctrl/Cmd+S saves, the way a spreadsheet does — this screen is a sheet.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!submitting) void save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const uncounted = products.length - counted.length;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <InventorySubNav countActive={counted.length > 0} />
      <PageHeader
        title={t("Stock Count", "स्टक गणना")}
        subtitle={t("Walk the shelves and type what is actually there. Only the differences are written to the ledger.", "सेल्फ हेरेर भएको मात्रा लेख्नुहोस्। फरक मात्र खातामा लेखिन्छ.")}
        icon={<ClipboardList size={22} />}
        actions={
          <>
            <Button variant="outline" onClick={acceptAllExpected} disabled={submitting}>
              <CheckCircle2 /> {t("Accept system figures", "सिस्टमको मात्रा राख्नुहोस्")}
            </Button>
            <Button variant="outline" onClick={clearAll} disabled={submitting || counted.length === 0}>
              <Eraser /> {confirmClear ? t("Really clear?", "पक्का खाली?") : t("Clear", "खाली")}
            </Button>
            <Button onClick={save} disabled={submitting || counted.length === 0}>
              {submitting ? <Loader2 className="animate-spin" /> : <Save />}
              {t("Save count", "गणना सुरक्षित")}
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label={t("Counted", "गनिएको")}
          value={`${counted.length}/${products.length}`}
          subtitle={t("items checked", "सामान चेक गरियो")}
          variant="brand"
          className={cn("cursor-pointer transition-all", filter === "all" && "ring-2 ring-brand")}
          onClick={() => setFilter("all")}
        />
        <StatCard
          label={t("Still to walk", "अझै बाँकी")}
          value={String(uncounted)}
          subtitle={uncounted > 0 ? t("remaining items", "बाँकी सामान") : t("all walked", "सबै गणना भयो")}
          variant={uncounted > 0 ? "warning" : "success"}
          className={cn("cursor-pointer transition-all", filter === "uncounted" && "ring-2 ring-status-warning-border")}
          onClick={() => setFilter((prev) => (prev === "uncounted" ? "all" : "uncounted"))}
        />
        <StatCard
          label={t("Differences", "फरक")}
          value={String(mismatches.length)}
          subtitle={mismatches.length > 0 ? t("variance found", "फरक भेटियो") : t("all matched", "सबै मिल्यो")}
          variant={mismatches.length > 0 ? "danger" : "success"}
          className={cn("cursor-pointer transition-all", filter === "diffs" && "ring-2 ring-status-danger-border")}
          onClick={() => setFilter((prev) => (prev === "diffs" ? "all" : "diffs"))}
        />
        <StatCard
          label={t("Shelf value change", "सेल्फ मूल्य फरक")}
          value={<Amount value={valueAtRisk} size="xl" color={valueAtRisk === 0 ? "brand" : valueAtRisk < 0 ? "danger" : "success"} weight="bold" showSign />}
          subtitle={valueAtRisk < 0 ? t("inventory loss", "स्टक नोक्सानी") : valueAtRisk > 0 ? t("inventory surplus", "स्टक बचत") : t("exact match", "बराबर हिसाब")}
          variant={valueAtRisk < 0 ? "danger" : valueAtRisk > 0 ? "success" : "default"}
        />
      </div>

      <div className="mb-3 space-y-2.5">
        <div className="relative w-full">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={t("Find a product, category or barcode…", "सामान, वर्ग वा बारकोड खोज्नुहोस्…")}
            className="pl-9"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x">
          <Chip
            type="button"
            pressed={filter === "all"}
            onClick={() => setFilter("all")}
            className="shrink-0 font-bold"
          >
            {t("All items", "सबै सामान")}
            <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "all" ? "bg-white/25 text-white" : "bg-surface-muted text-ink-muted")}>
              {products.length}
            </span>
          </Chip>

          <Chip
            type="button"
            pressed={filter === "uncounted"}
            onClick={() => setFilter("uncounted")}
            className={cn("shrink-0 font-bold", filter !== "uncounted" && uncounted > 0 && "border-status-warning-border bg-status-warning-bg text-status-warning-text")}
          >
            {t("Uncounted", "नगनिएको")}
            <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "uncounted" ? "bg-white/25 text-white" : "bg-status-warning-bg text-status-warning-text")}>
              {uncounted}
            </span>
          </Chip>

          <Chip
            type="button"
            pressed={filter === "diffs"}
            onClick={() => setFilter("diffs")}
            className={cn("shrink-0 font-bold", filter !== "diffs" && mismatches.length > 0 && "border-status-danger-border bg-status-danger-bg text-status-danger-text")}
          >
            {t("Differences", "फरक परेको")}
            <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "diffs" ? "bg-white/25 text-white" : "bg-status-danger-bg text-status-danger-text")}>
              {mismatches.length}
            </span>
          </Chip>
        </div>

        {categories.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x">
            <Chip
              type="button"
              pressed={selectedCategory === "all"}
              onClick={() => setSelectedCategory("all")}
              className="shrink-0 text-xs font-semibold"
            >
              {t("All Categories", "सबै वर्ग")}
            </Chip>
            {categories.map((cat) => (
              <Chip
                key={cat}
                type="button"
                pressed={selectedCategory === cat}
                onClick={() => setSelectedCategory(cat)}
                className="shrink-0 text-xs font-semibold"
              >
                {cat}
              </Chip>
            ))}
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={26} />}
          title={
            products.length === 0
              ? t("Nothing to count yet", "गणना गर्न केही छैन")
              : filter === "diffs"
                ? t("No differences found", "कुनै फरक फेला परेन")
                : filter === "uncounted"
                  ? t("All products have been counted!", "सबै सामान गनिसकियो!")
                  : t("Nothing matches that search", "खोजीमा केही मिलेन")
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
              onClick={() => {
                setFilter("all");
                setTerm("");
                setSelectedCategory("all");
              }}
            >
              {t("Show all products", "सबै सामान देखाउनुहोस्")}
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60 bg-card">
          {visible.map((p) => {
            const raw = entries[p.id] ?? "";
            const value = raw.trim() === "" ? null : Number(raw);
            const invalid = value !== null && (!Number.isFinite(value) || value < 0);
            const delta = value !== null && Number.isFinite(value) ? round2(value - p.expected) : 0;
            const touched = raw.trim() !== "";
            return (
              <li
                key={p.id}
                className={cn(
                  "flex flex-wrap items-center gap-3 px-3 py-2.5 sm:flex-nowrap sm:px-4",
                  touched && "bg-muted/30",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{p.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.category}
                    {p.barcode ? ` · ${p.barcode}` : ""}
                  </p>
                </div>

                <div className="w-24 shrink-0 text-right text-xs text-muted-foreground">
                  <div>{t("system", "सिस्टम")}</div>
                  <div className="font-mono text-sm font-semibold text-foreground">
                    {formatQuantity(p.expected)}
                  </div>
                </div>

                <Input
                  ref={(el) => {
                    if (el) inputs.current.set(p.id, el);
                    else inputs.current.delete(p.id);
                  }}
                  value={raw}
                  onChange={(e) => setEntry(p.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      focusNext(p.id);
                    }
                  }}
                  inputMode="decimal"
                  placeholder={t("counted", "गनिएको")}
                  aria-label={`Counted quantity for ${p.name}`}
                  className={cn(
                    "w-28 shrink-0 text-right font-mono",
                    invalid && "border-destructive focus-visible:ring-destructive",
                  )}
                />

                <div className="w-28 shrink-0 text-right">
                  {!touched ? (
                    <span className="text-xs text-muted-foreground/60">—</span>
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

      {mismatches.length > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-status-warning-border bg-status-warning-bg px-3.5 py-2.5 text-xs text-status-warning-text font-medium">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {t("products will change", "सामानको मात्रा बदलिन्छ")} ({mismatches.length})
            {valueAtRisk !== 0
              ? `, ${t("moving shelf value by", "सेल्फ मूल्य यति बदलिन्छ:")} ${formatNPR(valueAtRisk)}.`
              : "."}{" "}
            {t("Every difference is written to the stock ledger as a COUNT move so the change is traceable.", "हरेक फरक स्टक खातामा COUNT मुभको रूपमा लेखिन्छ — पछि हेर्न मिल्छ.")}
          </span>
        </p>
      )}
    </div>
  );
}
