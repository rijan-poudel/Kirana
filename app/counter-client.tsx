"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Boxes,
  Check,
  FileText,
  Pause,
  Pencil,
  Plus,
  RotateCcw,
  ScanBarcode,
  Search,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip, Segmented, SegmentedItem } from "@/components/ui/chip";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CustomerOption, PriceMode, ProductCardData, SellAs } from "@/lib/types";
import { formatDate, formatNPR, formatQuantity, formatTime, round2 } from "@/lib/format";
import { CountUpNpr, NprFlow } from "@/components/number-flow";
import { CART_STORAGE_KEY } from "@/lib/constants";
import { previewSalesBillNumber } from "@/actions/shop-actions";
import { cn } from "@/lib/utils";
import CheckoutDialog, { type CheckoutLine } from "./checkout-dialog";
import ScanDialog from "./scan-dialog";
import CustomerPicker from "./customer-picker";
import ProductQuickAddDialog from "./product-quick-add";
import PriceEditorDialog from "./price-editor-dialog";

type CartLine = {
  productId: string;
  quantity: number;
  unitName: string;
  /** Rate per unitName, exactly as charged — auto-filled from the shelf price, freely editable. */
  rate: number;
};

/** A bill parked mid-build while the shopkeeper serves the next customer. */
type HeldBill = {
  id: string;
  label: string; // name of the highest-value line, so it's recognisable at a glance
  mode: PriceMode;
  cart: CartLine[];
  total: number; // computed when held — display only
  heldAt: number;
};

/** All sellable units of a product: the base unit plus every configured pack size. */
export function unitOptions(product: ProductCardData) {
  return [{ name: product.baseUnit, factor: 1 }, ...product.units.map((u) => ({ name: u.name, factor: u.factor }))];
}

export function unitFactor(product: ProductCardData, unitName: string) {
  return unitOptions(product).find((u) => u.name === unitName)?.factor ?? 1;
}

/* ── Unit colour coding — one glance says kg vs pcs vs dozen ─────────────── */
type UnitTone = "kg" | "liter" | "dozen" | "pcs" | "default";

const UNIT_TONE_CLASSES: Record<UnitTone, string> = {
  kg: "border-eager-green/40 bg-eager-green/10 text-eager-green",
  liter: "border-pan-amber/50 bg-pan-amber/10 text-pan-amber",
  dozen: "border-purple-400/50 bg-purple-100 text-purple-700",
  pcs: "border-spark-blue/40 bg-spark-blue/10 text-spark-blue",
  default: "border-border bg-muted text-pencil-gray",
};

function unitTone(baseUnit: string, unitName: string): UnitTone {
  const u = unitName.toLowerCase();
  if (u.includes("dozen")) return "dozen";
  if (u.includes("liter") || u.includes("ml")) return "liter";
  // Pack sizes inherit the tone of what they pack: a Bora is 5 kg, so it's green.
  const base = baseUnit.toLowerCase();
  if (base.includes("kg")) return "kg";
  if (base.includes("liter")) return "liter";
  if (base.includes("pcs")) return "pcs";
  return "default";
}

function UnitChip({
  product,
  unitName,
  className,
}: {
  product: ProductCardData;
  unitName: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold",
        UNIT_TONE_CLASSES[unitTone(product.baseUnit, unitName)],
        className,
      )}
    >
      {unitName}
    </span>
  );
}

/** Shelf price for one unitName under the given mode — the auto-filled rate. */
function defaultRate(product: ProductCardData, unitName: string, mode: PriceMode): number {
  const price = mode === "wholesale" ? product.wholesalePrice : product.retailPrice;
  return round2(price * unitFactor(product, unitName));
}

/* ── Category → colour mapping (stable, derived from the name) ─────────── */
type CategoryTone = { dot: string; chip: string };

const CATEGORY_TONES: CategoryTone[] = [
  { dot: "bg-green-500", chip: "border-green-200 bg-green-50 text-green-800" },
  { dot: "bg-amber-500", chip: "border-amber-200 bg-amber-50 text-amber-800" },
  { dot: "bg-sky-500", chip: "border-sky-200 bg-sky-50 text-sky-800" },
  { dot: "bg-violet-500", chip: "border-violet-200 bg-violet-50 text-violet-800" },
  { dot: "bg-rose-500", chip: "border-rose-200 bg-rose-50 text-rose-800" },
  { dot: "bg-lime-600", chip: "border-lime-200 bg-lime-50 text-lime-800" },
  { dot: "bg-orange-500", chip: "border-orange-200 bg-orange-50 text-orange-800" },
  { dot: "bg-cyan-500", chip: "border-cyan-200 bg-cyan-50 text-cyan-800" },
];

function categoryTone(category: string): CategoryTone {
  let hash = 0;
  for (let i = 0; i < category.length; i++) hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  return CATEGORY_TONES[hash % CATEGORY_TONES.length];
}

let sharedAudioCtx: AudioContext | null = null;
function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null;
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/** Web Audio API POS confirmation beep — zero network audio files. */
function playScanBeep() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1400, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  } catch {
    // Autoplay restrictions or headless environment
  }
}

/** Web Audio feedback tone when switching between Retail and Wholesale */
function playModeSwitchSound(m: PriceMode) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (m === "wholesale") {
      // Solid resonant mechanical tone for wholesale bulk mode
      osc.type = "triangle";
      osc.frequency.setValueAtTime(420, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(560, ctx.currentTime + 0.09);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } else {
      // Crisp light rising chime for retail mode
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(680, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
    }
  } catch {
    // Autoplay restrictions or headless environment
  }
}

/** Column rhythm for the bill sheet — header and every row share it, so the
 *  bill lines up like a real paper bill. */
const BILL_GRID =
  "grid grid-cols-[1.75rem_minmax(0,1fr)_12rem_4.75rem_5.5rem_1.75rem] items-center gap-2";

export default function CounterClient({
  products,
  customers,
  quickIds,
  todayStats,
}: {
  products: ProductCardData[];
  customers: CustomerOption[];
  quickIds: string[];
  todayStats: { bills: number; salesValue: number; cashCollected: number };
}) {
  const router = useRouter();
  const [mode, setMode] = useState<PriceMode>("retail");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  // False until the saved bill has been read back from localStorage. The
  // persist effect below must not run before that, or a refresh landing in the
  // first render's flush writes an EMPTY cart over the one being restored.
  const [cartHydrated, setCartHydrated] = useState(false);
  // A regular customer pinned on the counter: every bill is charged to them and
  // checkout skips the "who is this?" step. Stays until explicitly cleared.
  const [pinnedCustomerId, setPinnedCustomerId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [category, setCategory] = useState("all");
  const [scanOpen, setScanOpen] = useState(false);
  // The scan card's camera switch — the card can sit on screen with the lens
  // parked (drag it wherever) and one tap turns the scanner back on.
  const [scanActive, setScanActive] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState<{ barcode: string } | null>(null);
  const [quickAddResumeScan, setQuickAddResumeScan] = useState(false);
  // Products created mid-scan that haven't landed in the server-rehydrated
  // `products` prop yet.  Merged into `workingProducts` so cart lines render
  // immediately, even before a page refresh.
  const [localProducts, setLocalProducts] = useState<ProductCardData[]>([]);
  // Text being typed into a bill cell (qty / rate / disc), keyed by line — lets
  // an input hold intermediate states like "" or "0." without losing the line.
  const [cellDraft, setCellDraft] = useState<{
    key: string;
    field: "qty" | "rate";
    value: string;
  } | null>(null);
  // On mobile/tablet screens (< xl), toggle between bill view and products shelf.
  const [mobileTab, setMobileTab] = useState<"bill" | "shelf">("bill");
  // Live clock for the masthead and the bill header.
  const [now, setNow] = useState(() => new Date());
  // "Scan accepted" cue at the search box — the counter silently ringed up.
  const [scanFlash, setScanFlash] = useState(false);
  // The bill line the newest scan landed on, ringed in green so the shopkeeper
  // sees *which* row just changed and can retype its quantity without hunting.
  // A repeat scan of an item already on the bill only bumps the qty, so without
  // this the second scan looks like it did nothing.
  const [flashLineKey, setFlashLineKey] = useState<string | null>(null);
  // PAN bill: off for everyday sales; switched on, the bill becomes a formal
  // invoice — the number is assigned by the server, never typed, so two tax
  // invoices can never come out the same, and the sheet turns amber.
  const [panMode, setPanMode] = useState(false);
  const [nextBillNo, setNextBillNo] = useState<string | null>(null);
  /** Bumped after each sale so the bill-number preview re-reads itself. */
  const [salesCount, setSalesCount] = useState(0);
  // Product whose shelf price is being fixed from the counter.
  const [priceEdit, setPriceEdit] = useState<ProductCardData | null>(null);
  const scanFlashTimer = useRef<number | null>(null);
  const flashLineTimer = useRef<number | null>(null);
  const loadedRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  // Scroll target of the bill's line list + the keys already rendered, so a
  // freshly scanned line gets a one-time entrance and the list stays pinned
  // to the newest item.
  const billLinesRef = useRef<HTMLDivElement>(null);
  const seenLineKeysRef = useRef<Set<string>>(new Set());

  // ── Hardware scanner state ─────────────────────────────────────────────
  // A USB scanner is just a keyboard that types a code in one fast burst and
  // hits Enter. We watch the capture phase so a scan lands on the bill even
  // when focus is in a quantity input, a customer field, or anywhere else the
  // digits would otherwise corrupt.
  const scanBufRef = useRef("");
  const scanPrevTsRef = useRef(0);
  const scanStartRef = useRef(0);
  const scanSlowRef = useRef(false);
  // Latest versions of the pieces the keydown listener reads, so it never
  // captures a stale closure no matter how many renders have passed.
  const scanRouteRef = useRef((_code: string) => {});
  const scanCueRef = useRef<() => void>(() => {});
  const scanGuardRef = useRef(false);
  // The last barcode the camera read — seeded into the scan dialog's presence
  // guard each time it opens, so an item still in frame doesn't double-add.
  const lastScanCodeRef = useRef<string | null>(null);

  // When a product is created from an unknown barcode and server revalidation
  // hasn't landed yet, the local copy keeps the cart rendering correct.
  const workingProducts = useMemo(() => {
    const localById = new Map(localProducts.map((p) => [p.id, p]));
    return [...products.filter((p) => !localById.has(p.id)), ...localById.values()];
  }, [products, localProducts]);

  const workingProductMap = useMemo(() => new Map(workingProducts.map((p) => [p.id, p] as const)), [workingProducts]);

  // Barcode → product, keyed once by lowercase so every scan is an O(1) lookup
  // instead of a linear scan of the whole catalog.
  const barcodeMap = useMemo(() => {
    const map = new Map<string, ProductCardData>();
    for (const p of workingProducts) {
      const code = (p.barcode ?? "").toLowerCase();
      if (code) map.set(code, p);
    }
    return map;
  }, [workingProducts]);

  // Lowercased once up front so a fast scanner typing in a barcode never pays
  // for repeated toLowerCase() calls on every keystroke.
  const searchIndex = useMemo(
    () =>
      workingProducts.map((p) => ({
        p,
        name: p.name.toLowerCase(),
        category: p.category.toLowerCase(),
        barcode: (p.barcode ?? "").toLowerCase(),
      })),
    [workingProducts],
  );

  // Restore the in-progress bill and any parked bills exactly once on mount —
  // a refresh mid-transaction must never wipe the counter cart. Lines saved by
  // older builds (no rate/discount) get their rate backfilled from the shelf.
  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        mode?: PriceMode;
        cart?: CartLine[];
        held?: HeldBill[];
        customerId?: string | null;
      };
      const parsedMode: PriceMode = parsed.mode === "wholesale" ? "wholesale" : "retail";
      if (parsed.mode === "retail" || parsed.mode === "wholesale") setMode(parsed.mode);
      if (typeof parsed.customerId === "string" && customers.some((c) => c.id === parsed.customerId)) {
        setPinnedCustomerId(parsed.customerId);
      }
      if (Array.isArray(parsed.cart)) {
        const restored: CartLine[] = [];
        for (const line of parsed.cart) {
          const product = typeof line?.productId === "string" ? workingProductMap.get(line.productId) : undefined;
          if (!product) continue;
          const unit = unitOptions(product).find((u) => u.name === line.unitName) ?? unitOptions(product)[0];
          const quantity = Number(line?.quantity);
          if (!Number.isFinite(quantity) || quantity <= 0) continue;
          const capped = Math.min(quantity, product.stockQuantity / unit.factor);
          if (capped <= 0) continue;
          const rate = Number(line?.rate);
          restored.push({
            productId: product.id,
            quantity: capped,
            unitName: unit.name,
            rate: Number.isFinite(rate) && rate > 0 ? round2(rate) : defaultRate(product, unit.name, parsedMode),
          });
        }
        setCart(restored);
      }
      if (Array.isArray(parsed.held)) {
        const held: HeldBill[] = [];
        for (const bill of parsed.held) {
          if (typeof bill?.id !== "string" || !Array.isArray(bill.cart) || bill.cart.length === 0) continue;
          const modeOk = bill.mode === "retail" || bill.mode === "wholesale";
          held.push({
            id: bill.id,
            label: typeof bill.label === "string" && bill.label.trim() ? bill.label : "Held bill",
            mode: modeOk ? bill.mode : "retail",
            cart: bill.cart,
            total: Number(bill.total) || 0,
            heldAt: Number(bill.heldAt) || Date.now(),
          });
        }
        setHeldBills(held);
      }
    } catch {
      // Corrupted saved cart — start with a clean basket instead of crashing.
    } finally {
      setCartHydrated(true);
    }
  }, [workingProductMap, customers]);

  // Persist every cart change so the bill (and any parked bills) survive refreshes.
  useEffect(() => {
    if (!cartHydrated) return;
    try {
      window.localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({ mode, cart, held: heldBills, customerId: pinnedCustomerId }),
      );
    } catch {
      // Storage unavailable — billing still works, it just won't survive a refresh.
    }
  }, [cartHydrated, mode, cart, heldBills, pinnedCustomerId]);

  // Keep the counter clock fresh — receipts and held-bill timing depend on it.
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // The number the current bill will be issued under. Only fetched while PAN
  // mode is on, and re-read after every completed sale so the next one is right.
  useEffect(() => {
    if (!panMode) {
      setNextBillNo(null);
      return;
    }
    let live = true;
    void previewSalesBillNumber().then((r) => {
      if (live) setNextBillNo(r.ok ? r.data : null);
    });
    return () => {
      live = false;
    };
  }, [panMode, salesCount]);

  // Clear any pending scan cue timer when the page unmounts.
  useEffect(
    () => () => {
      if (scanFlashTimer.current) window.clearTimeout(scanFlashTimer.current);
    },
    [],
  );

  const holdBillRef = useRef<() => void>(() => {});

  // Counter keyboard shortcuts:
  // - F2: Open checkout
  // - F4: Hold / Park current bill
  // - /: Focus search box (when not already typing in an input)
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      const active = document.activeElement;
      const isInput =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable);

      if (event.key === "F2" && cart.length > 0) {
        event.preventDefault();
        setCheckoutOpen(true);
      } else if (event.key === "F4" && cart.length > 0 && !checkoutOpen) {
        event.preventDefault();
        holdBillRef.current();
      } else if ((event.key === "F8" || (event.altKey && (event.key === "w" || event.key === "W"))) && !checkoutOpen) {
        event.preventDefault();
        const nextMode: PriceMode = mode === "retail" ? "wholesale" : "retail";
        playModeSwitchSound(nextMode);
        setMode(nextMode);
      } else if (event.key === "/" && !isInput && !checkoutOpen && !scanOpen) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cart.length, checkoutOpen, scanOpen, mode]);

  // Hardware barcode scanner: recognises the tell-tale fast burst and routes
  // the code to the bill from wherever focus happens to be. Characters arrive
  // with a sub-80ms gap; a human never types that fast, so normal typing and
  // Enter-to-search keep working unchanged.
  useEffect(() => {
    const SCAN_GAP_MAX = 80; // ms between keystrokes
    const SCAN_WINDOW = 1800; // ms allowance for the whole code
    const SCAN_MIN_LEN = 4;

    function onScanKey(event: globalThis.KeyboardEvent) {
      if (scanGuardRef.current) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const now = performance.now();
      const gap = now - scanPrevTsRef.current;
      scanPrevTsRef.current = now;

      if (event.key.length === 1) {
        const buf = scanBufRef.current;
        if (buf.length > 0 && gap > SCAN_GAP_MAX) scanSlowRef.current = true;
        if (buf.length === 0) scanStartRef.current = now;
        if (buf.length === 1 && gap <= SCAN_GAP_MAX) {
          // Second character arrived instantly — it's a scanner, not a human.
          // Pull focus back to the search box so the rest of the code types
          // there instead of into whatever field happened to be focused.
          if (document.activeElement && document.activeElement !== searchRef.current) {
            searchRef.current?.focus();
          }
        }
        scanBufRef.current = buf + event.key;
        return;
      }

      if (event.key === "Enter") {
        const code = scanBufRef.current;
        const isBurst = !scanSlowRef.current && code.length >= SCAN_MIN_LEN;
        const inWindow = now - scanStartRef.current <= SCAN_WINDOW;
        const digits = code.replace(/[^0-9]/g, "").length;
        scanBufRef.current = "";
        scanSlowRef.current = false;
        if (isBurst && inWindow && (digits >= 3 || code.length >= 8)) {
          event.preventDefault();
          event.stopPropagation();
          // Commit anything mid-edit so focus lands somewhere safe.
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          setQuery("");
          setSearchOpen(false);
          scanRouteRef.current(code);
          scanCueRef.current();
          browseRefocus();
        }
      }
    }
    document.addEventListener("keydown", onScanKey, true);
    return () => document.removeEventListener("keydown", onScanKey, true);
  }, []);

  // Keep the newest bill line visible as the basket grows — a long receipt
  // must never push the item you just scanned out of view.
  useEffect(() => {
    const el = billLinesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [cart]);

  // A re-scan of something already on the bill doesn't add a row, so the
  // scroll-to-bottom above leaves the eye in the wrong place. Pull the row
  // that just changed into view instead.
  useEffect(() => {
    if (!flashLineKey) return;
    // CSS.escape because a unit name is shop-entered text and could contain a
    // quote or bracket, which would make querySelector throw.
    const row = billLinesRef.current?.querySelector(`[data-line-key="${CSS.escape(flashLineKey)}"]`);
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [flashLineKey, cart]);

  const term = query.trim().toLowerCase();

  /** Is this product available in the current retail/wholesale mode? */
  function isSoldInMode(p: ProductCardData): boolean {
    if (mode === "wholesale") return p.sellAs !== "RETAIL";
    return p.sellAs !== "WHOLESALE";
  }

  const searchResults = useMemo(() => {
    if (!term) return [];
    return searchIndex
      .filter((s) => (s.name.includes(term) || s.category.includes(term) || s.barcode.includes(term)) && isSoldInMode(s.p))
      .slice(0, 8)
      .map((s) => s.p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchIndex, term, mode]);

  useEffect(() => setHighlight(0), [query]);

  const categories = useMemo(
    () => [...new Set(workingProducts.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [workingProducts],
  );

  // How many sellable items each category holds — the shelf's category chips
  // show it so the shopkeeper knows a tap is worth it before making one.
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let sellable = 0;
    for (const p of workingProducts) {
      if (!isSoldInMode(p)) continue;
      sellable += 1;
      if (p.category) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    }
    return { counts, sellable };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workingProducts, mode]);

  const browseProducts = useMemo(
    () => workingProducts.filter((p) => (category === "all" || p.category === category) && isSoldInMode(p)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workingProducts, category, mode],
  );

  const quickProducts = useMemo(
    () => quickIds.map((id) => workingProductMap.get(id)).filter((p): p is ProductCardData => !!p && isSoldInMode(p)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quickIds, workingProductMap, mode],
  );

  /** Bill lines with every number the sheet and checkout need. The rate on the
   *  bill is the contract — overridden rates flow to the ledger unchanged. */
  const cartLines = useMemo<CheckoutLine[]>(() => {
    const lines: CheckoutLine[] = [];
    for (const line of cart) {
      const product = workingProductMap.get(line.productId);
      if (!product) continue;
      const factor = unitFactor(product, line.unitName);
      const baseQuantity = round2(line.quantity * factor);
      const subtotal = round2(line.quantity * line.rate);
      lines.push({
        productId: product.id,
        name: product.name,
        quantity: line.quantity,
        unitName: line.unitName,
        factor,
        baseUnit: product.baseUnit,
        baseQuantity,
        unitPrice: factor === 1 ? line.rate : round2(line.rate / factor),
        subtotal,
        rate: line.rate,
      });
    }
    return lines;
  }, [cart, workingProductMap]);

  const cartTotal = round2(cartLines.reduce((sum, line) => sum + line.subtotal, 0));

  function addOne(productId: string, unitName?: string) {
    const product = workingProductMap.get(productId);
    if (!product) return;
    const unit = unitName ?? product.baseUnit;
    const factor = unitFactor(product, unit);
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === productId && l.unitName === unit);
      if (existing) {
        return prev.map((l) =>
          l === existing ? { ...l, quantity: Math.min(l.quantity + 1, product.stockQuantity / factor) } : l,
        );
      }
      if (product.stockQuantity <= 0) {
        toast.error(`${product.name} is out of stock.`);
        return prev;
      }
      // Cap the first tap at what's actually on the shelf (e.g. 0.5 kg left).
      return [
        ...prev,
        {
          productId,
          quantity: Math.min(1, product.stockQuantity / factor),
          unitName: unit,
          rate: defaultRate(product, unit, mode),
        },
      ];
    });
  }

  function setQuantity(productId: string, unitName: string, quantity: number) {
    const product = workingProductMap.get(productId);
    if (!product) return;
    const factor = unitFactor(product, unitName);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setCart((prev) => prev.filter((l) => !(l.productId === productId && l.unitName === unitName)));
      return;
    }
    const capped = Math.min(quantity, product.stockQuantity / factor);
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === productId && l.unitName === unitName);
      if (existing) return prev.map((l) => (l === existing ? { ...l, quantity: capped } : l));
      return capped > 0
        ? [
            ...prev,
            { productId, quantity: capped, unitName, rate: defaultRate(product, unitName, mode) },
          ]
        : prev;
    });
  }

  /** The rate on the bill is whatever the shopkeeper says it is. */
  function setLineRate(productId: string, unitName: string, rate: number) {
    const safe = Number.isFinite(rate) && rate >= 0 ? round2(rate) : 0;
    setCart((prev) =>
      prev.map((l) => (l.productId === productId && l.unitName === unitName ? { ...l, rate: safe } : l)),
    );
  }

  function setLineUnit(productId: string, fromUnit: string, toUnit: string) {
    const product = workingProductMap.get(productId);
    if (!product) return;
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === productId && l.unitName === fromUnit);
      if (!existing) return prev;
      // Merge into the target unit line if one exists (e.g. 3 pcs + 1 Carton).
      const target = prev.find((l) => l.productId === productId && l.unitName === toUnit && l !== existing);
      if (target) {
        const fromFactor = unitFactor(product, fromUnit);
        const toFactor = unitFactor(product, toUnit);
        const movedBase = existing.quantity * fromFactor;
        return prev
          .filter((l) => l !== existing)
          .map((l) =>
            l === target
              ? { ...l, quantity: Math.min(l.quantity + movedBase / toFactor, product.stockQuantity / toFactor) }
              : l,
          );
      }
      // The rate was per the old unit — reset it to the shelf price of the new
      // one rather than silently mispricing a Dozen at a pcs rate.
      return prev.map((l) =>
        l === existing ? { ...l, unitName: toUnit, rate: defaultRate(product, toUnit, mode) } : l,
      );
    });
  }

  // Switching retail/wholesale re-prices the bill to the new shelf rates —
  // a deliberate act, so it's announced. Held-bill restores suppress this so
  // a parked bill comes back with exactly the rates it left with.
  const modeRef = useRef<PriceMode>(mode);
  const suppressRepriceRef = useRef(false);
  const cartRef = useRef(cart);
  cartRef.current = cart;
  useEffect(() => {
    if (modeRef.current === mode) return;
    modeRef.current = mode;
    if (suppressRepriceRef.current) {
      suppressRepriceRef.current = false;
      return;
    }
    if (cartRef.current.length === 0) return;
    setCart((prev) =>
      prev.map((l) => {
        const product = workingProductMap.get(l.productId);
        return product ? { ...l, rate: defaultRate(product, l.unitName, mode) } : l;
      }),
    );
    toast(`Rates set to ${mode === "wholesale" ? "wholesale" : "retail"} prices.`);
  }, [mode, workingProductMap]);

  function addFromSearch(product: ProductCardData) {
    addOne(product.id);
    setQuery("");
    setSearchOpen(false);
    browseRefocus();
  }

  // Bring the floating scan card up with the lens live — the one action every
  // "Scan" entry point (floating button, search field, masthead) funnels into.
  function openScanCard() {
    setScanActive(true);
    setScanOpen(true);
  }

  // Ring one bill line as "just scanned" for a beat. This is the only feedback
  // a repeat scan gets — the row already existed, so only its qty moved.
  function flashLine(lineKey: string) {
    setFlashLineKey(lineKey);
    if (flashLineTimer.current) window.clearTimeout(flashLineTimer.current);
    flashLineTimer.current = window.setTimeout(() => setFlashLineKey(null), 1600);
  }

  function addFromScan(code: string, quiet = false) {
    const normalized = code.trim();
    const product = barcodeMap.get(normalized.toLowerCase());
    if (!product) {
      // Unknown barcode — the customer is holding an item we haven't filed yet.
      // Park the camera and collect the essentials now, then resume scanning.
      setScanOpen(false);
      setScanActive(false);
      setQuickAddResumeScan(true);
      setQuickAdd({ barcode: normalized });
      return;
    }
    if (!isSoldInMode(product)) {
      toast.error(
        `${product.name} is not sold ${mode === "wholesale" ? "at wholesale" : "at retail"} price. Switch to ${
          mode === "wholesale" ? "Retail" : "Wholesale"
        } mode first.`,
      );
      return;
    }
    lastScanCodeRef.current = normalized;
    playScanBeep();
    addOne(product.id);
    // Point at the row that changed and scroll it into view, so the eye lands
    // on the item and its quantity box is right there to correct.
    flashLine(`${product.id}-${product.baseUnit}`);
    // Quiet in the scanner path — the bill visibly updates, no toast per item.
    if (!quiet) toast.success(`${product.name} added to the bill.`);
  }

  // After picking an item with the keyboard (search), return focus to the search
  // box so scanning can continue without reaching for the mouse.
  function browseRefocus() {
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && searchResults.length > 0) {
      event.preventDefault();
      setHighlight((h) => Math.min(h + 1, searchResults.length - 1));
      return;
    }
    if (event.key === "ArrowUp" && searchResults.length > 0) {
      event.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
      return;
    }
    if (event.key === "Escape") {
      setSearchOpen(false);
      setQuery("");
      return;
    }
    if (event.key !== "Enter") return;
    // Hardware barcode scanners type the code then press Enter. Read the input's
    // live value — React state can lag a fast scanner by a keystroke, and the
    // trailing characters are exactly what makes an exact barcode match fail.
    const typed = event.currentTarget.value.trim().toLowerCase();
    if (!typed) return;
    const exact = barcodeMap.get(typed);
    if (exact) {
      addFromSearch(exact);
      return;
    }
    // Looks like a barcode but not in the catalog — offer to create it.
    // Hardware-scanned barcodes are typically 4+ digits with no spaces.
    if (!typed.includes(" ") && typed.length >= 4) {
      setQuickAddResumeScan(false);
      setQuickAdd({ barcode: event.currentTarget.value.trim() });
      setQuery("");
      return;
    }
    // Otherwise treat as a product-name search.
    const target = searchResults[highlight] ?? searchResults[0];
    if (target) addFromSearch(target);
  }

  /** "Bora Chawal" — the name of the line contributing the most money. */
  function describeCart() {
    let label = "Bill";
    let best = -1;
    for (const line of cartLines) {
      if (line.subtotal > best) {
        best = line.subtotal;
        label = line.name;
      }
    }
    return { label, total: best >= 0 ? best : cartTotal };
  }

  /** Park the current bill so the next customer can be served. */
  function holdBill() {
    if (cart.length === 0) return;
    const { label, total } = describeCart();
    setHeldBills((prev) => [
      ...prev,
      { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, label, mode, cart, total, heldAt: Date.now() },
    ]);
    setCart([]);
    toast.success(`“${label}” parked — the next customer is up.`);
  }
  holdBillRef.current = holdBill;

  /** Bring a parked bill back. If a new bill is half-built, park it first. */
  function restoreHeld(id: string) {
    const held = heldBills.find((h) => h.id === id);
    if (!held) return;
    if (cart.length > 0) {
      const { label, total } = describeCart();
      setHeldBills((prev) => [
        ...prev.filter((h) => h.id !== id),
        { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, label, mode, cart, total, heldAt: Date.now() },
      ]);
    } else {
      setHeldBills((prev) => prev.filter((h) => h.id !== id));
    }
    const restored: CartLine[] = [];
    for (const line of held.cart) {
      const product = workingProductMap.get(line.productId);
      if (!product) continue;
      const unit = unitOptions(product).find((u) => u.name === line.unitName) ?? unitOptions(product)[0];
      const quantity = Number(line.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) continue;
      const capped = Math.min(quantity, product.stockQuantity / unit.factor);
      if (capped <= 0) continue;
      const rate = Number(line.rate);
      restored.push({
        productId: product.id,
        quantity: capped,
        unitName: unit.name,
        rate: Number.isFinite(rate) && rate > 0 ? round2(rate) : defaultRate(product, unit.name, held.mode),
      });
    }
    // The parked bill keeps its own rates — don't let the mode-change effect
    // re-price it to the new mode's shelf.
    suppressRepriceRef.current = true;
    setMode(held.mode);
    setCart(restored);
    toast.success(`“${held.label}” is back on the counter.`);
  }

  function dropHeld(id: string) {
    const held = heldBills.find((h) => h.id === id);
    setHeldBills((prev) => prev.filter((h) => h.id !== id));
    if (held) toast.success(`Parked bill “${held.label}” removed.`);
  }

  function handleCheckoutSuccess() {
    setCheckoutOpen(false);
    setCart([]);
    setPanMode(false);
    // A sale consumed a bill number, so the next preview must be re-read.
    setSalesCount((n) => n + 1);
    router.refresh();
    browseRefocus();
  }

  /** After the product creator: drop the item on the bill right away if requested. */
  function handleQuickAddCreated(product: ProductCardData, addToBill: boolean) {
    setLocalProducts((prev) => [...prev, product]);
    setQuickAdd(null);
    if (addToBill && product.stockQuantity > 0) {
      setCart((prev) => [
        ...prev,
        { productId: product.id, quantity: Math.min(1, product.stockQuantity), unitName: product.baseUnit, rate: defaultRate(product, product.baseUnit, mode) },
      ]);
    }
    // Resume scanning the basket, or return focus to the search box.
    if (quickAddResumeScan) {
      requestAnimationFrame(() => openScanCard());
    } else {
      browseRefocus();
    }
  }

  const totalLines = cartLines.length;
  const cartCount = cartLines.reduce((sum, l) => sum + l.quantity, 0);
  scanRouteRef.current = addFromScan;
  scanCueRef.current = () => {
    playScanBeep();
    setScanFlash(true);
    if (scanFlashTimer.current) window.clearTimeout(scanFlashTimer.current);
    scanFlashTimer.current = window.setTimeout(() => setScanFlash(false), 450);
  };
  scanGuardRef.current = checkoutOpen || scanOpen || !!quickAdd || !!priceEdit;

  // Keys that are appearing for the first time — one gentle entrance per line.
  const newLineKeys = useMemo(() => {
    const keys = new Set(cartLines.map((l) => `${l.productId}-${l.unitName}`));
    const fresh = new Set(cartLines.map((l) => `${l.productId}-${l.unitName}`).filter((k) => !seenLineKeysRef.current.has(k)));
    seenLineKeysRef.current = keys;
    return fresh;
  }, [cartLines]);

  return (
    <div className="mx-auto max-w-[1500px] px-4 pt-4 pb-36 md:px-6 md:pt-5 xl:pb-10">
      {/* Masthead: date + today's pulse · search · quick actions */}
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fresh-leaf to-eager-green text-white shadow-lg shadow-eager-green/30">
            <ShoppingBasket size={20} />
          </span>
          <div className="min-w-0">
            <p className="font-heading text-sm font-extrabold leading-tight text-charcoal">
              {formatDate(now)}, {formatTime(now)}
            </p>
            <p className="truncate text-xs font-medium text-pencil-gray">
              {todayStats.bills} bill{todayStats.bills === 1 ? "" : "s"} today ·{" "}
              <CountUpNpr value={todayStats.cashCollected} className="font-bold text-eager-green" /> cash in
            </p>
          </div>
        </div>

        {/* Search / scan field — full width on mobile, centre stage on desktop */}
        <div className="relative order-last w-full min-w-0 basis-full md:order-none md:basis-auto md:flex-1">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-pencil-gray/70" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)}
            onKeyDown={handleSearchKey}
            placeholder="Scan barcode or type item… (सामान खोज्नुहोस्)"
            aria-label="Search products or scan a barcode"
            autoComplete="off"
            className={cn(
              "h-12 w-full rounded-xl border border-faded-gray bg-white pr-11 pl-11 text-sm font-semibold text-charcoal placeholder:font-medium placeholder:text-pencil-gray/60 focus:border-eager-green focus:ring-3 focus:ring-eager-green/20 focus:outline-none",
              scanFlash && "border-eager-green ring-3 ring-eager-green/30",
            )}
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery("");
                setSearchOpen(false);
                browseRefocus();
              }}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-pencil-gray hover:text-charcoal"
            >
              <X size={16} />
            </button>
          ) : (
            <div className="absolute top-1/2 right-3 -translate-y-1/2 flex items-center gap-1.5">
              <kbd className="pointer-events-none hidden md:inline-flex h-5 select-none items-center rounded border border-border bg-muted/70 px-1.5 font-mono text-[10px] font-bold text-muted-foreground">
                /
              </kbd>
              <button
                type="button"
                aria-label="Scan with camera"
                onMouseDown={(e) => e.preventDefault()}
                onClick={openScanCard}
                className="text-pencil-gray hover:text-eager-green"
              >
                <ScanBarcode size={17} />
              </button>
            </div>
          )}

          {searchOpen && !!query.trim() && (
            <div className="absolute top-full right-0 left-0 z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-faded-gray bg-white p-1.5 shadow-lg">
              {searchResults.length === 0 ? (
                <div className="px-3 py-3 text-center">
                  <p className="text-sm font-semibold text-charcoal">Nothing matches “{query.trim()}”.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setQuickAddResumeScan(false);
                      setQuickAdd({ barcode: query.trim() });
                      setQuery("");
                    }}
                  >
                    <Plus /> Create “{query.trim()}” as a product
                  </Button>
                </div>
              ) : (
                searchResults.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    ref={(el) => {
                      if (i === highlight && el) el.scrollIntoView({ block: "nearest" });
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addFromSearch(p)}
                    onMouseEnter={() => setHighlight(i)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left",
                      i === highlight && "bg-storybook-green",
                    )}
                  >
                    <span className={cn("h-2 w-2 shrink-0 rounded-full", categoryTone(p.category).dot)} />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold text-charcoal">{p.name}</span>
                    <UnitChip product={p} unitName={p.baseUnit} />
                    <span
                      className={cn(
                        "shrink-0 text-sm font-extrabold tabular-nums flex items-center gap-1",
                        mode === "wholesale" ? "text-indigo-600" : "text-eager-green",
                      )}
                    >
                      {mode === "wholesale" && (
                        <span className="rounded bg-indigo-50 px-1 py-0.5 text-[9px] font-black text-indigo-700 border border-indigo-200/60">
                          थोक
                        </span>
                      )}
                      {formatNPR(mode === "wholesale" ? p.wholesalePrice : p.retailPrice)}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link href="/inventory" prefetch={true} title="Add or fix products">
            <Button variant="outline" className="gap-1.5">
              <Boxes /> Products
            </Button>
          </Link>
          <Button variant="outline" className="gap-1.5" onClick={openScanCard}>
            <ScanBarcode /> Scan
          </Button>
        </div>
      </header>

      {/* Mobile view switcher: toggle between Bill review and Products shelf on tablets/phones */}
      <Segmented aria-label="Counter view" className="mb-3 flex h-11 w-full xl:hidden">
        <SegmentedItem type="button" checked={mobileTab === "bill"} onClick={() => setMobileTab("bill")}>
          <ShoppingCart size={15} />
          <span>Current Bill</span>
          <span
            className={cn(
              "rounded-full px-1.5 py-px text-[10px] font-bold tabular-nums",
              mobileTab === "bill" ? "bg-white/25 text-white" : "bg-border/70 text-charcoal",
            )}
          >
            {totalLines}
          </span>
        </SegmentedItem>
        <SegmentedItem type="button" checked={mobileTab === "shelf"} onClick={() => setMobileTab("shelf")}>
          <Boxes size={15} />
          <span>Products Shelf</span>
        </SegmentedItem>
      </Segmented>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(380px,0.85fr)]">
        {/* ── The bill — the star of the counter ── */}
        <section className={cn("min-w-0", mobileTab !== "bill" && "hidden xl:block")}>
          <div
            className={cn(
              "overflow-hidden rounded-2xl border bg-white transition-all duration-200",
              // On the counter the total and the two big actions are the whole
              // point of the page, so from the counter's width up the panel
              // becomes a viewport-height column: the lines scroll inside it and
              // the summary stays put instead of drifting below the fold as the
              // bill grows. (12.5rem = frame inset + page padding + the two-row
              // masthead above the panel.)
              "xl:sticky xl:top-4 xl:flex xl:max-h-[calc(100dvh-12.5rem)] xl:flex-col",
              panMode
                ? "border-amber-300 ring-2 ring-amber-400/30"
                : mode === "wholesale"
                  ? "border-indigo-400/90 ring-4 ring-indigo-500/10 shadow-lg shadow-indigo-500/5"
                  : "border-faded-gray shadow-xs hover:border-green-300/70",
            )}
          >
            {/* Bill header: Dedicated Top Mode Switcher + PAN Invoice & Date */}
            <div
              className={cn(
                "shrink-0 border-b-2 p-3 transition-colors",
                panMode
                  ? "border-amber-200 bg-amber-50/50"
                  : mode === "wholesale"
                    ? "border-indigo-200 bg-gradient-to-r from-indigo-50/80 via-white to-indigo-50/40"
                    : "border-faded-gray/70 bg-white",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Dedicated Top Mode Switcher */}
                <div
                  className={cn(
                    "inline-flex items-center rounded-xl p-1 shadow-2xs transition-all",
                    mode === "wholesale"
                      ? "bg-indigo-100/90 border border-indigo-200"
                      : "bg-green-50/90 border border-green-200/90",
                  )}
                  role="tablist"
                  aria-label="Pricing mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "retail"}
                    onClick={() => {
                      if (mode !== "retail") {
                        playModeSwitchSound("retail");
                        setMode("retail");
                      }
                    }}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-black transition-all cursor-pointer",
                      mode === "retail"
                        ? "bg-green-600 text-white shadow-sm shadow-green-700/25 scale-[1.02]"
                        : "text-pencil-gray hover:text-charcoal hover:bg-white/60",
                    )}
                  >
                    <ShoppingBag size={14} className={mode === "retail" ? "text-white" : "text-pencil-gray"} />
                    <span>Retail (खुद्रा)</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "wholesale"}
                    onClick={() => {
                      if (mode !== "wholesale") {
                        playModeSwitchSound("wholesale");
                        setMode("wholesale");
                      }
                    }}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-black transition-all cursor-pointer",
                      mode === "wholesale"
                        ? "bg-indigo-600 text-white shadow-sm shadow-indigo-700/30 scale-[1.02] ring-2 ring-indigo-400/40"
                        : "text-pencil-gray hover:text-charcoal hover:bg-white/60",
                    )}
                  >
                    <Boxes size={14} className={mode === "wholesale" ? "text-white" : "text-pencil-gray"} />
                    <span>Wholesale (थोक)</span>
                  </button>
                </div>

                {/* Right controls: PAN invoice toggle & Live Date */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={panMode}
                    onClick={() => setPanMode(!panMode)}
                    title="Tax invoice for businesses — the bill number is assigned automatically"
                    className={cn(
                      "flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition-all cursor-pointer",
                      panMode
                        ? "border-amber-400 bg-amber-400 text-amber-950 shadow-sm"
                        : "border-faded-gray bg-white text-pencil-gray hover:border-amber-300 hover:text-amber-800",
                    )}
                  >
                    <FileText size={15} /> PAN bill
                  </button>
                  {panMode && (
                    <span
                      className="flex h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-sm font-extrabold tabular-nums text-amber-900"
                      title="This bill's number, assigned automatically"
                    >
                      <span className="text-[10px] font-bold tracking-wider text-amber-700/80 uppercase">No.</span>
                      {nextBillNo ?? "…"}
                    </span>
                  )}
                  <p className={cn("hidden sm:block text-xs font-bold pl-1", panMode ? "text-amber-900" : "text-pencil-gray")}>
                    {formatDate(now)}
                  </p>
                </div>
              </div>

              {/* Wholesale Mode Active Banner — High-visibility feedback */}
              {mode === "wholesale" && (
                <div className="mt-2.5 flex items-center justify-between rounded-xl border border-indigo-200/90 bg-gradient-to-r from-indigo-500/10 via-indigo-500/15 to-indigo-500/5 px-3 py-1.5 text-indigo-950 animate-in fade-in slide-in-from-top-1 duration-200">
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-indigo-600 text-white shadow-2xs">
                      <Boxes size={12} />
                    </span>
                    <span className="text-xs font-black uppercase tracking-wider text-indigo-900">
                      थोक दर सक्रिय (Wholesale Mode Active)
                    </span>
                    <span className="hidden md:inline-block text-[11px] font-medium text-indigo-700/90">
                      • Bulk & carton rates applied
                    </span>
                  </div>
                  <span className="rounded-full bg-indigo-200/80 px-2 py-0.5 text-[10px] font-black tracking-wide text-indigo-800 uppercase">
                    WHOLESALE
                  </span>
                </div>
              )}

              {/* Clean full-width customer picker row */}
              <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-faded-gray/60 bg-muted/30 px-3 py-2">
                <UserRound size={16} className="shrink-0 text-pencil-gray" />
                <div className="min-w-0 flex-1">
                  <CustomerPicker
                    customers={customers}
                    selectedId={pinnedCustomerId}
                    onSelect={(id) => setPinnedCustomerId(id)}
                    allowClear
                    label="Bill to (ग्राहक)"
                  />
                </div>
                {pinnedCustomerId && (
                  <span className="hidden sm:inline-flex items-center rounded-md bg-green-50 px-2 py-0.5 text-[10px] font-bold text-green-800 border border-green-200">
                    Pinned Regular
                  </span>
                )}
              </div>
            </div>

            {/* The bill sheet — scrolls vertically, header stays pinned */}
            <div
              ref={billLinesRef}
              className="max-h-[52vh] min-h-[200px] overflow-auto xl:max-h-none xl:min-h-0 xl:flex-1"
            >
              {totalLines === 0 ? (
                <div className="flex h-[200px] flex-col items-center justify-center gap-2 p-4 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-storybook-green text-eager-green">
                    <ShoppingCart size={26} />
                  </span>
                  <p className="text-sm font-extrabold text-charcoal">The bill is empty</p>
                  <p className="max-w-[34ch] text-xs leading-relaxed text-pencil-gray">
                    Scan a barcode or tap any item on the shelf — it lands here as bill row 1.
                  </p>
                </div>
              ) : (
                <div className="min-w-[30rem] px-3.5">
                  <div
                    className={cn(
                      BILL_GRID,
                      "sticky top-0 z-10 -mx-3.5 border-b-2 px-3.5 py-2 text-[10px] font-extrabold tracking-wider uppercase transition-colors",
                      panMode
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : mode === "wholesale"
                          ? "border-indigo-200 bg-indigo-50/80 text-indigo-900"
                          : "border-faded-gray bg-slate-50/80 text-pencil-gray",
                    )}
                  >
                    <span className="text-center">S.No</span>
                    <span>Item</span>
                    <span>Qty</span>
                    <span className="text-right">Rate</span>
                    <span className="text-right">Total</span>
                    <span />
                  </div>

                  {cartLines.map((line, index) => {
                    const product = workingProductMap.get(line.productId);
                    if (!product) return null;
                    const lineKey = `${line.productId}-${line.unitName}`;
                    const qtyValue = cellDraft?.key === lineKey && cellDraft.field === "qty" ? cellDraft.value : String(line.quantity);
                    const rateValue = cellDraft?.key === lineKey && cellDraft.field === "rate" ? cellDraft.value : String(line.rate);
                    const commit = () => setCellDraft(null);
                    return (
                      <div
                        key={lineKey}
                        data-line-key={lineKey}
                        className={cn(
                          BILL_GRID,
                          "border-b border-faded-gray/50 py-2 last:border-0",
                          newLineKeys.has(lineKey) && "animate-in fade-in slide-in-from-bottom-1 duration-200 ease-out",
                          // The row the last scan touched — a wash that fades,
                          // so you always know which item just went on the bill.
                          flashLineKey === lineKey &&
                            cn(
                              "-mx-2 rounded-lg px-2 ring-2 transition-colors duration-500",
                              mode === "wholesale"
                                ? "bg-indigo-500/10 ring-indigo-500/60"
                                : "bg-eager-green/10 ring-eager-green/60",
                            ),
                        )}
                      >
                        <span className="text-center text-sm font-bold text-pencil-gray tabular-nums">{index + 1}</span>
                        <p className="min-w-0 truncate text-sm font-bold text-charcoal" title={line.name}>
                          {line.name}
                        </p>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setQuantity(line.productId, line.unitName, Math.max(0, round2(line.quantity - 1)))}
                            className="flex h-9 w-6 shrink-0 items-center justify-center rounded border border-faded-gray bg-muted/60 text-xs font-bold text-charcoal hover:bg-muted active:scale-90 transition-transform cursor-pointer"
                            title="Decrease quantity by 1"
                            aria-label={`Decrease ${line.name} quantity`}
                          >
                            −
                          </button>
                          <input
                            value={qtyValue}
                            inputMode="decimal"
                            aria-label={`Quantity of ${line.name} in ${line.unitName}`}
                            onChange={(e) => {
                              setCellDraft({ key: lineKey, field: "qty", value: e.target.value });
                              const parsed = Number.parseFloat(e.target.value);
                              if (Number.isFinite(parsed) && parsed > 0) setQuantity(line.productId, line.unitName, parsed);
                            }}
                            onFocus={(e) => e.currentTarget.select()}
                            onBlur={commit}
                            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                            className={cn(
                              "h-9 w-10 shrink-0 rounded border border-faded-gray bg-white text-center text-sm font-bold text-charcoal tabular-nums focus:outline-none",
                              mode === "wholesale" ? "focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30" : "focus:border-eager-green focus:ring-1 focus:ring-eager-green/30"
                            )}
                          />
                          <button
                            type="button"
                            onClick={() => setQuantity(line.productId, line.unitName, round2(line.quantity + 1))}
                            className="flex h-9 w-6 shrink-0 items-center justify-center rounded border border-faded-gray bg-muted/60 text-xs font-bold text-charcoal hover:bg-muted active:scale-90 transition-transform cursor-pointer"
                            title="Increase quantity by 1"
                            aria-label={`Increase ${line.name} quantity`}
                          >
                            +
                          </button>
                          <Select value={line.unitName} onValueChange={(v) => v && setLineUnit(line.productId, line.unitName, v)}>
                            <SelectTrigger
                              size="sm"
                              aria-label={`Unit for ${line.name}`}
                              className={cn("h-9 min-w-0 flex-1 rounded text-xs", UNIT_TONE_CLASSES[unitTone(product.baseUnit, line.unitName)])}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {unitOptions(product).map((u) => (
                                <SelectItem key={u.name} value={u.name}>
                                  {u.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        {/* The rate on the bill is the contract — editable per line. */}
                        <input
                          value={rateValue}
                          inputMode="decimal"
                          aria-label={`Rate for ${line.name} per ${line.unitName}`}
                          placeholder="rate"
                          onChange={(e) => {
                            setCellDraft({ key: lineKey, field: "rate", value: e.target.value });
                            const parsed = Number.parseFloat(e.target.value);
                            if (Number.isFinite(parsed) && parsed >= 0) setLineRate(line.productId, line.unitName, parsed);
                          }}
                          onFocus={(e) => e.currentTarget.select()}
                          onBlur={commit}
                          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                          className={cn(
                            "h-9 w-full rounded border border-faded-gray bg-white px-2 text-right text-sm font-bold text-charcoal tabular-nums focus:outline-none",
                            mode === "wholesale" ? "focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30" : "focus:border-eager-green focus:ring-1 focus:ring-eager-green/30"
                          )}
                        />
                        <div className="text-right">
                          <NprFlow value={line.subtotal} className="text-sm font-extrabold text-charcoal" willChange />
                          {line.factor !== 1 && (
                            <div className="text-[10px] font-medium text-pencil-gray tabular-nums">
                              = {formatQuantity(line.baseQuantity)} {line.baseUnit}
                            </div>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${line.name} from the bill`}
                          className="hover:text-destructive"
                          onClick={() => setQuantity(line.productId, line.unitName, 0)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer: summary · total · actions */}
            <div
              className={cn(
                "shrink-0 border-t-2 bg-white p-4 transition-colors",
                panMode
                  ? "border-amber-200"
                  : mode === "wholesale"
                    ? "border-indigo-200"
                    : "border-faded-gray/70",
              )}
            >
              <div className="mb-2.5 flex items-center justify-between px-1 text-xs font-semibold text-pencil-gray">
                <span className="flex items-center gap-1.5">
                  <span className="font-extrabold text-charcoal">{totalLines}</span> line{totalLines === 1 ? "" : "s"} ·{" "}
                  <span className="font-extrabold text-charcoal">{formatQuantity(cartCount)}</span> qty
                  {mode === "wholesale" && (
                    <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 border border-indigo-200/60">
                      Wholesale Rate
                    </span>
                  )}
                </span>
              </div>
              <div
                className={cn(
                  "flex items-center justify-between rounded-xl bg-gradient-to-br px-4 py-3.5 shadow-sm transition-all",
                  panMode
                    ? "from-amber-300 to-amber-500 text-amber-950 shadow-amber-400/25"
                    : mode === "wholesale"
                      ? "from-indigo-600 to-indigo-800 text-white shadow-indigo-600/25 ring-2 ring-indigo-400/30"
                      : "from-green-600 to-green-700 text-white shadow-green-600/25",
                )}
              >
                <div className="flex flex-col">
                  <span className="text-[10px] font-black tracking-wider uppercase opacity-90">
                    {mode === "wholesale" ? "Wholesale Total (थोक कुल)" : "Total (जम्मा रकम)"}
                  </span>
                  <span className="text-xs font-bold opacity-80">
                    {totalLines} {totalLines === 1 ? "line item" : "line items"}
                  </span>
                </div>
                <NprFlow value={cartTotal} className="font-heading text-3xl font-black" willChange />
              </div>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="outline"
                  size="lg"
                  className="h-14 flex-1 gap-1.5 text-charcoal font-extrabold"
                  onClick={holdBill}
                  disabled={totalLines === 0}
                >
                  <Pause size={17} /> Hold bill
                  <kbd className="rounded-md border border-border bg-muted/80 px-1.5 text-[10px] font-extrabold text-muted-foreground">F4</kbd>
                </Button>
                <Button
                  variant={mode === "wholesale" ? "wholesale" : "default"}
                  size="lg"
                  className="h-14 flex-1 gap-1.5 font-black text-white text-base shadow-md"
                  onClick={() => setCheckoutOpen(true)}
                  disabled={totalLines === 0}
                >
                  <Check size={19} /> {mode === "wholesale" ? "Wholesale Pay" : "Checkout"}
                  <kbd className="rounded-md border border-white/25 px-1.5 text-[10px] font-extrabold">F2</kbd>
                </Button>
              </div>
            </div>
          </div>

          {/* Parked customers — bills held mid-build */}
          {heldBills.length > 0 && (
            <section className="mt-5" aria-label="Parked customers">
              <h2 className="mb-2 flex items-center gap-1.5 px-1 text-xs font-extrabold tracking-wider text-pencil-gray uppercase">
                <Pause size={13} /> Parked customers ({heldBills.length})
              </h2>
              <div className="space-y-2">
                {heldBills.map((held) => (
                  <div
                    key={held.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-faded-gray bg-white px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-charcoal">{held.label}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-pencil-gray">
                        <span className="font-extrabold text-charcoal">{formatNPR(held.total)}</span>
                        <span>·</span>
                        {held.mode === "wholesale" ? (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-700 border border-indigo-200/60">
                            Wholesale (थोक)
                          </span>
                        ) : (
                          <span className="rounded bg-green-50 px-1.5 py-0.5 text-[10px] font-bold text-green-800 border border-green-200/60">
                            Retail (खुद्रा)
                          </span>
                        )}
                        <span>·</span>
                        <span>{formatTime(new Date(held.heldAt))}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button variant="outline" size="sm" className="gap-1" onClick={() => restoreHeld(held.id)}>
                        <RotateCcw /> Bring back
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Drop parked bill ${held.label}`}
                        className="hover:text-destructive"
                        onClick={() => dropHeld(held.id)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </section>

        {/* ── Products shelf — the right rail ── */}
        <aside
          className={cn(
            "min-w-0 space-y-4 xl:max-h-[calc(100dvh-12.5rem)] xl:overflow-y-auto xl:pr-1 xl:scrollbar-none",
            mobileTab !== "shelf" && "hidden xl:block",
          )}
        >
          {mode === "wholesale" && (
            <div className="flex items-center justify-between rounded-xl border border-indigo-200/90 bg-gradient-to-r from-indigo-50/90 via-indigo-50/40 to-white px-3.5 py-2.5 shadow-2xs animate-in fade-in duration-200">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-2xs">
                  <Boxes size={13} />
                </span>
                <div>
                  <p className="text-xs font-black text-indigo-950">Wholesale Shelf Rates (थोक दर)</p>
                  <p className="text-[11px] font-medium text-indigo-700/80">Tiles reflect bulk & carton rates</p>
                </div>
              </div>
              <span className="rounded-full bg-indigo-100 border border-indigo-200 px-2 py-0.5 text-[10px] font-black text-indigo-700 uppercase">
                थोक
              </span>
            </div>
          )}

          {quickProducts.length > 0 && (
            <section aria-label="Daily prices">
              <div className="mb-2 flex items-baseline justify-between px-1">
                <h2 className="text-xs font-extrabold tracking-wider text-pencil-gray uppercase">
                  {mode === "wholesale" ? "Wholesale Daily Prices" : "Daily prices"}
                </h2>
                <p className="hidden text-[11px] font-medium text-pencil-gray/80 lg:block">Tap a tile to add · tap the pencil to fix its rate</p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
                {quickProducts.map((p) => (
                  <ProductTile key={`quick-${p.id}`} product={p} mode={mode} onAdd={() => addOne(p.id)} onEditPrice={() => setPriceEdit(p)} />
                ))}
              </div>
            </section>
          )}

          {categories.length > 0 && (
            <section aria-label="All items">
              <h2 className="mb-2 px-1 text-xs font-extrabold tracking-wider text-pencil-gray uppercase">All items</h2>
              {categories.length > 1 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {["all", ...categories].map((c) => (
                    <Chip
                      key={c}
                      type="button"
                      pressed={category === c}
                      onClick={() => setCategory(c)}
                      className="shrink-0"
                    >
                      {c === "all" ? "All" : c}
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-px text-[10px] font-bold tabular-nums",
                          category === c ? "bg-white/25 text-white" : "bg-muted text-pencil-gray",
                        )}
                      >
                        {c === "all" ? categoryCounts.sellable : (categoryCounts.counts.get(c) ?? 0)}
                      </span>
                    </Chip>
                  ))}
                </div>
              )}
              {browseProducts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-faded-gray p-6 text-center text-xs font-semibold text-pencil-gray">
                  No items in this category yet.
                </div>
              ) : (
                <div className="grid max-h-[52vh] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 xl:max-h-none xl:overflow-visible 2xl:grid-cols-3">
                  {browseProducts.map((p) => (
                    <ProductTile key={p.id} product={p} mode={mode} onAdd={() => addOne(p.id)} onEditPrice={() => setPriceEdit(p)} />
                  ))}
                </div>
              )}
            </section>
          )}
        </aside>
      </div>

      {/* Floating scan button — parked in the bottom-right corner on every
          screen; on mobile it rides above the fixed tab bar. */}
      {!checkoutOpen && !scanOpen && !quickAdd && !priceEdit && (
        <button
          type="button"
          aria-label="Scan a barcode with the camera"
          title="Scan barcode"
          onClick={openScanCard}
          className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] xl:right-6 xl:bottom-6 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-eager-green bg-white text-eager-green shadow-xl shadow-charcoal/20 transition hover:scale-105 hover:bg-eager-green hover:text-white active:scale-95 sm:h-14 sm:w-14"
        >
          <ScanBarcode size={24} />
        </button>
      )}

      {/* Camera scanner — a floating, draggable card, not a modal */}
      <ScanDialog
        open={scanOpen}
        onOpenChange={(v) => {
          setScanOpen(v);
          if (!v) setScanActive(false);
        }}
        onDetected={(code) => addFromScan(code, true)}
        labelForCode={(code) => barcodeMap.get(code.toLowerCase())?.name ?? null}
        inline
        active={scanActive}
        onActiveChange={setScanActive}
        onDeactivate={() => setScanOpen(false)}
        initialPresence={lastScanCodeRef.current}
      />

      {/* Checkout — takes exactly the lines on the bill */}
      <CheckoutDialog
        open={checkoutOpen}
        mode={mode}
        total={cartTotal}
        lines={cartLines}
        customers={customers}
        presetCustomerId={pinnedCustomerId}
        isPanBill={panMode}
        onClose={() => {
          setCheckoutOpen(false);
          browseRefocus();
        }}
        onSuccess={handleCheckoutSuccess}
      />

      {/* Quick product creation for unknown barcodes / search misses */}
      {quickAdd && (
        <ProductQuickAddDialog
          open
          barcode={quickAdd.barcode}
          existingCategories={categories}
          resumeScan={quickAddResumeScan}
          onCreated={handleQuickAddCreated}
          onCancel={() => {
            setQuickAdd(null);
            if (quickAddResumeScan) requestAnimationFrame(() => openScanCard());
            else browseRefocus();
          }}
        />
      )}

      {/* Today's-rate editor, opened from a shelf tile's name */}
      {priceEdit && <PriceEditorDialog product={priceEdit} onClose={() => setPriceEdit(null)} />}

      {/* Mobile action bar — always mounted, so the total and the two big
          actions sit in the same place whether or not the bill has lines yet. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-faded-gray bg-white/95 shadow-[0_-4px_16px_rgba(0,4,55,0.06)] backdrop-blur-sm xl:hidden">
        <div className="mx-auto max-w-lg px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]">
          <div className="mb-2 flex items-baseline justify-between gap-2 px-0.5">
            <button
              type="button"
              onClick={() => setMobileTab("bill")}
              className={cn(
                "flex items-center gap-1.5 truncate text-[11px] font-extrabold tracking-wider uppercase transition-colors hover:text-eager-green",
                totalLines === 0 ? "text-pencil-gray/70" : "text-pencil-gray",
              )}
            >
              <span>
                {totalLines === 0
                  ? "Bill is empty"
                  : `${totalLines} line${totalLines === 1 ? "" : "s"} · ${formatQuantity(cartCount)} qty`}
              </span>
              {mobileTab !== "bill" && totalLines > 0 && (
                <span className="rounded bg-eager-green/10 px-1.5 py-0.5 text-[9px] font-bold text-eager-green">
                  View bill
                </span>
              )}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="lg"
              className="h-12 shrink-0 gap-1.5"
              onClick={holdBill}
              disabled={totalLines === 0}
            >
              <Pause /> Hold
            </Button>
            <Button
              variant="default"
              size="lg"
              className="h-12 flex-1 justify-between gap-2 px-4"
              onClick={() => setCheckoutOpen(true)}
              disabled={totalLines === 0}
            >
              <span className="flex items-center gap-1.5">
                <Check /> Checkout
              </span>
              <NprFlow value={cartTotal} className="text-base" willChange />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Shelf tile: tap the tile to add one, tap the pencil to fix today's rate ── */
function ProductTile({
  product,
  mode,
  onAdd,
  onEditPrice,
}: {
  product: ProductCardData;
  mode: PriceMode;
  onAdd: () => void;
  onEditPrice: () => void;
}) {
  const out = product.stockQuantity <= 0;
  const price = mode === "wholesale" ? product.wholesalePrice : product.retailPrice;
  return (
    <div
      onClick={out ? undefined : onAdd}
      role="button"
      tabIndex={out ? -1 : 0}
      onKeyDown={(e) => {
        if (!out && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onAdd();
        }
      }}
      aria-label={out ? `${product.name} (Out of stock)` : `Add 1 ${product.name} to bill`}
      className={cn(
        "group relative flex flex-col justify-between rounded-xl border border-faded-gray bg-white p-2.5 transition-all text-left select-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        out
          ? "opacity-55 cursor-not-allowed"
          : mode === "wholesale"
            ? "cursor-pointer hover:-translate-y-0.5 hover:border-indigo-500 hover:shadow-md active:scale-[0.98]"
            : "cursor-pointer hover:-translate-y-0.5 hover:border-eager-green hover:shadow-md active:translate-y-0 active:scale-[0.98]",
      )}
    >
      <div className="flex items-start justify-between gap-1">
        <span className="flex min-w-0 flex-1 items-start gap-1.5">
          <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", categoryTone(product.category).dot)} />
          <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-bold text-charcoal">
            {product.name}
          </span>
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEditPrice();
          }}
          title={`Fix ${product.name}'s shelf rate`}
          aria-label={`Fix ${product.name}'s rate`}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-pencil-gray hover:bg-muted hover:text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Pencil size={12} className="opacity-60 transition-opacity group-hover:opacity-100" />
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between gap-1">
        <UnitChip product={product} unitName={product.baseUnit} />
        <div className="flex items-center gap-1">
          {mode === "wholesale" && (
            <span className="rounded bg-indigo-50 px-1 py-0.5 text-[9px] font-black text-indigo-700 border border-indigo-200/60">
              थोक
            </span>
          )}
          <NprFlow
            value={price}
            className={cn(
              "text-sm font-black tabular-nums",
              mode === "wholesale" ? "text-indigo-600" : "text-charcoal",
            )}
          />
        </div>
      </div>

      {out ? (
        <Badge variant="destructive" className="absolute top-2 right-8 px-1.5 text-[9px]">
          Out
        </Badge>
      ) : product.stockQuantity <= product.lowStockAt ? (
        <Badge variant="warning" className="absolute top-2 right-8 px-1.5 text-[9px]">
          Low ({product.stockQuantity})
        </Badge>
      ) : null}
    </div>
  );
}
