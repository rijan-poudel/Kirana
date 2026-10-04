"use client";

import { useEffect, useMemo, useRef, useState, memo, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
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
import { useLanguage } from "@/components/language";
import { EmptyState } from "@/components/ui/empty-state";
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
  /** The regular pinned when this bill was parked — restoring must not
   *  re-bill the parked basket to whoever happens to be pinned now. */
  customerId?: string | null;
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
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold",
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
  "grid grid-cols-[2.5rem_minmax(0,1fr)_9.75rem_4.25rem_4.75rem_1.75rem] items-center gap-1.5";

export default function CounterClient({
  products,
  customers,
  quickIds,
  todayStats,
  paymentQrDataUrl,
  receiptWidthMm,
}: {
  products: ProductCardData[];
  customers: CustomerOption[];
  quickIds: string[];
  todayStats: { bills: number; salesValue: number; cashCollected: number };
  /** The shop's payment QR, printed on checkout receipts when set. */
  paymentQrDataUrl?: string | null;
  /** Receipt paper width for the printer (58/76/80 mm). */
  receiptWidthMm?: number;
}) {
  const router = useRouter();
  const { t } = useLanguage();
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
  const [nextBillNoFailed, setNextBillNoFailed] = useState(false);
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
  // Shelf tiles memoize against product+mode, so their tap handlers go through
  // this ref instead of closing over a render's cart — the dispatch is always
  // the freshest addOne.
  const addOneRef = useRef<(productId: string, unitName?: string) => void>(() => {});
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
        let droppedLines = 0;
        let shortLines = 0;
        for (const line of parsed.cart) {
          const product = typeof line?.productId === "string" ? workingProductMap.get(line.productId) : undefined;
          if (!product) {
            droppedLines += 1;
            continue;
          }
          const unit = unitOptions(product).find((u) => u.name === line.unitName) ?? unitOptions(product)[0];
          const quantity = Number(line?.quantity);
          if (!Number.isFinite(quantity) || quantity <= 0) continue;
          const capped = Math.min(quantity, product.stockQuantity / unit.factor);
          if (capped <= 0) {
            droppedLines += 1;
            continue;
          }
          if (capped < quantity) shortLines += 1;
          const rate = Number(line?.rate);
          restored.push({
            productId: product.id,
            quantity: capped,
            unitName: unit.name,
            rate: Number.isFinite(rate) && rate > 0 ? round2(rate) : defaultRate(product, unit.name, parsedMode),
          });
        }
        setCart(restored);
        if (droppedLines > 0 || shortLines > 0) {
          toast.error(
            [
              droppedLines > 0
                ? t(`${droppedLines} line${droppedLines === 1 ? "" : "s"} of the saved bill left off — no longer on the shelf.`, `सुरक्षित बिलको ${droppedLines} लाइन हटाइयो — सेल्फमा छैन।`)
                : "",
              shortLines > 0
                ? t(`${shortLines} line${shortLines === 1 ? "" : "s"} reduced to what's on the shelf.`, `${shortLines} लाइन सेल्फको मात्रामा घटाइयो।`)
                : "",
            ]
              .filter(Boolean)
              .join(" "),
          );
        }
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
            customerId: typeof bill.customerId === "string" ? bill.customerId : null,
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
  // Two counter tabs in the same browser share localStorage — without a lock the
  // idle one used to overwrite the saved bill (and parked bills) with its stale
  // copy on its next change, and a refresh resurrected the wrong basket. The
  // tab writing a bill claims the heartbeat lock and persists; the other one is
  // warned once and keeps its bill in memory only (last active tab wins).
  const COUNTER_LOCK_KEY = "mg-counter-tab-lock";
  const tabIdRef = useRef(Math.random().toString(36).slice(2));
  const toldTabRef = useRef(false);
  const persistenceBlockedRef = useRef(false);

  useEffect(() => {
    const HEARTBEAT_MS = 4000;
    const STALE_MS = 12_000;
    const markBlocked = () => {
      persistenceBlockedRef.current = true;
      if (!toldTabRef.current) {
        toldTabRef.current = true;
        toast(t("This counter is also open in another tab — bills save from the tab you last touch.", "यो काउन्टर अर्को ट्याबमा पनि खुला छ — अन्तिममा छुने ट्याबबाट मात्र बिल सुरक्षित हुन्छ।"));
      }
    };
    const claim = () => {
      window.localStorage.setItem(COUNTER_LOCK_KEY, JSON.stringify({ id: tabIdRef.current, ts: Date.now() }));
    };
    const tryAcquire = () => {
      try {
        const raw = window.localStorage.getItem(COUNTER_LOCK_KEY);
        const lock = raw ? (JSON.parse(raw) as { id?: string; ts?: number }) : null;
        const foreignFresh = lock && lock.id !== tabIdRef.current && typeof lock.ts === "number" && Date.now() - lock.ts < STALE_MS;
        if (foreignFresh) {
          markBlocked();
          return;
        }
        claim();
        persistenceBlockedRef.current = false;
      } catch {
        // Storage unavailable — persistence is already best-effort.
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === COUNTER_LOCK_KEY && event.newValue) {
        try {
          const lock = JSON.parse(event.newValue) as { id?: string; ts?: number };
          if (lock.id && lock.id !== tabIdRef.current) markBlocked();
        } catch {
          // Malformed heartbeat — ignore.
        }
      }
    };
    tryAcquire();
    const heartbeat = window.setInterval(tryAcquire, HEARTBEAT_MS);
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener("storage", onStorage);
      try {
        const raw = window.localStorage.getItem(COUNTER_LOCK_KEY);
        const lock = raw ? (JSON.parse(raw) as { id?: string }) : null;
        if (lock?.id === tabIdRef.current) window.localStorage.removeItem(COUNTER_LOCK_KEY);
      } catch {
        // Nothing to release.
      }
    };
  }, []);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      // Claim first so the other tab hears it lost the lock before the bill
      // lands; its storage listener flags it before it can clobber back.
      window.localStorage.setItem(COUNTER_LOCK_KEY, JSON.stringify({ id: tabIdRef.current, ts: Date.now() }));
      persistenceBlockedRef.current = false;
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
    previewSalesBillNumber()
      .then((r) => {
        if (!live) return;
        setNextBillNo(r.ok ? r.data : null);
        setNextBillNoFailed(!r.ok);
      })
      .catch(() => {
        // A transport failure (server restarting) must not leave the PAN chip
        // showing "…" forever — the chip has an explicit failed state for it.
        if (live) setNextBillNoFailed(true);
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
        // Full precision — the server charges round2(rate × quantity) from
        // this, so a pack line billed at Rs. 100/dozen lands as exactly
        // Rs. 100 on the ledger instead of 8.33 × 12 = Rs. 99.96.
        unitPrice: factor === 1 ? line.rate : line.rate / factor,
        subtotal,
        rate: line.rate,
      });
    }
    return lines;
  }, [cart, workingProductMap]);

  const cartTotal = round2(cartLines.reduce((sum, line) => sum + line.subtotal, 0));

  // A product deleted on another screen vanishes from the working set on the
  // next router.refresh — say so instead of silently shrinking the bill.
  const toldMissingRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const missing = new Set(cart.filter((l) => !workingProductMap.get(l.productId)).map((l) => l.productId));
    const fresh = [...missing].filter((id) => !toldMissingRef.current.has(id));
    toldMissingRef.current = missing;
    if (fresh.length > 0) {
      toast.error(
        t(
          `${fresh.length === 1 ? "1 line was" : `${fresh.length} lines were`} removed from the bill — no longer on the shelf.`,
          `बिलबाट ${fresh.length} लाइन हटाइयो — सेल्फमा छैन।`,
        ),
      );
    }
  }, [cart, workingProductMap]);

  const wholesaleSavings = useMemo(() => {
    if (mode !== "wholesale") return 0;
    let saved = 0;
    for (const line of cartLines) {
      const product = workingProductMap.get(line.productId);
      if (!product) continue;
      const unit = unitOptions(product).find((u) => u.name === line.unitName) ?? { factor: 1 };
      const retailRate = round2(product.retailPrice * unit.factor);
      if (retailRate > line.rate) {
        saved += (retailRate - line.rate) * line.quantity;
      }
    }
    return round2(saved);
  }, [mode, cartLines, workingProductMap]);

  function addOne(productId: string, unitName?: string) {
    const product = workingProductMap.get(productId);
    if (!product) return;
    const unit = unitName ?? product.baseUnit;
    const factor = unitFactor(product, unit);
    const shelf = product.stockQuantity / factor;
    const existing = cart.find((l) => l.productId === productId && l.unitName === unit);
    if (!existing && shelf <= 0) {
      toast.error(t(`${product.name} is out of stock.`, `${product.name} सेल्फमा छैन।`));
      return;
    }
    // A tap past the shelf is refused loudly — silently clamping hid short
    // bills until the customer was already at the till.
    const requested = (existing?.quantity ?? 0) + 1;
    if (requested > shelf) {
      toast.error(
        t(`Only ${formatQuantity(shelf)} ${unit} of ${product.name} on the shelf — the bill stays at ${formatQuantity(shelf)}.`, `${product.name} सेल्फमा ${formatQuantity(shelf)} ${unit} मात्र छ — बिल ${formatQuantity(shelf)} मै रहन्छ।`),
      );
      return;
    }
    setCart((prev) => {
      if (prev.some((l) => l.productId === productId && l.unitName === unit)) {
        return prev.map((l) =>
          l.productId === productId && l.unitName === unit ? { ...l, quantity: round2(l.quantity + 1) } : l,
        );
      }
      return [
        ...prev,
        {
          productId,
          quantity: Math.min(1, shelf),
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
    const shelf = product.stockQuantity / factor;
    if (quantity > shelf) {
      // Typed past the shelf — say so instead of snapping the input back with
      // no explanation.
      toast.error(t(`Only ${formatQuantity(shelf)} ${unitName} of ${product.name} on the shelf.`, `सेल्फमा ${product.name} ${formatQuantity(shelf)} ${unitName} मात्र छ।`));
    }
    const capped = Math.min(quantity, shelf);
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
    const prev = cartRef.current;
    const existing = prev.find((l) => l.productId === productId && l.unitName === fromUnit);
    if (!existing) return;
    // Merge into the target unit line if one exists (e.g. 3 pcs + 1 Carton).
    const target = prev.find((l) => l.productId === productId && l.unitName === toUnit && l !== existing);
    if (target) {
      const fromFactor = unitFactor(product, fromUnit);
      const toFactor = unitFactor(product, toUnit);
      const movedBase = existing.quantity * fromFactor;
      const merged = target.quantity + movedBase / toFactor;
      const capped = Math.min(merged, product.stockQuantity / toFactor);
      if (capped < merged) {
        toast.error(t(`Only ${formatQuantity(capped)} ${toUnit} of ${product.name} on the shelf — the merged line was clamped.`, `सेल्फमा ${product.name} ${formatQuantity(capped)} ${toUnit} मात्र छ — लाइन घटाइयो।`));
      }
      setCart(
        prev
          .filter((l) => l !== existing)
          .map((l) => (l === target ? { ...l, quantity: capped } : l)),
      );
      return;
    }
    // The rate was per the old unit — reset it to the shelf price of the new
    // one rather than silently mispricing a Dozen at a pcs rate.
    setCart(prev.map((l) => (l === existing ? { ...l, unitName: toUnit, rate: defaultRate(product, toUnit, mode) } : l)));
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
    toast(t(`Rates set to ${mode === "wholesale" ? "wholesale" : "retail"} prices.`, `दरहरू ${mode === "wholesale" ? "थोक" : "खुद्रा"} मा मिलाइयो।`));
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
        t(
          `${product.name} is not sold ${mode === "wholesale" ? "at wholesale" : "at retail"} price. Switch to ${
            mode === "wholesale" ? "Retail" : "Wholesale"
          } mode first.`,
          `${product.name} ${mode === "wholesale" ? "थोक" : "खुद्रा"} दरमा बिक्री हुँदैन। पहिले ${mode === "wholesale" ? "खुद्रा" : "थोक"} मा जानुहोस्।`,
        ),
      );
      return;
    }
    lastScanCodeRef.current = normalized;
    // No beep here — the camera card and the hardware-scanner cue each ring
    // once already, and this used to overlap them into a double blip.
    addOne(product.id);
    // Point at the row that changed and scroll it into view, so the eye lands
    // on the item and its quantity box is right there to correct.
    flashLine(`${product.id}-${product.baseUnit}`);
    // Quiet in the scanner path — the bill visibly updates, no toast per item.
    if (!quiet) toast.success(t(`${product.name} added to the bill.`, `${product.name} बिलमा थपियो।`));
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
    // Hardware-scanned barcodes are numeric (or mixed alphanumeric codes);
    // a plain typed word like "ghee" is a product search, not a barcode.
    const looksLikeBarcode = !typed.includes(" ") && typed.length >= 4 && /\d/.test(typed);
    if (looksLikeBarcode) {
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
      { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, label, mode, cart, total, heldAt: Date.now(), customerId: pinnedCustomerId },
    ]);
    setCart([]);
    toast.success(t(`“${label}” parked — the next customer is up.`, `“${label}” राखियो — अर्को ग्राहक कतारमा।`));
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
        { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, label, mode, cart, total, heldAt: Date.now(), customerId: pinnedCustomerId },
      ]);
    } else {
      setHeldBills((prev) => prev.filter((h) => h.id !== id));
    }
    const restored: CartLine[] = [];
    let droppedLines = 0;
    let shortLines = 0;
    for (const line of held.cart) {
      const product = workingProductMap.get(line.productId);
      if (!product) {
        droppedLines += 1;
        continue;
      }
      const unit = unitOptions(product).find((u) => u.name === line.unitName) ?? unitOptions(product)[0];
      const quantity = Number(line.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) continue;
      const capped = Math.min(quantity, product.stockQuantity / unit.factor);
      if (capped <= 0) {
        droppedLines += 1;
        continue;
      }
      if (capped < quantity) shortLines += 1;
      const rate = Number(line.rate);
      restored.push({
        productId: product.id,
        quantity: capped,
        unitName: unit.name,
        rate: Number.isFinite(rate) && rate > 0 ? round2(rate) : defaultRate(product, unit.name, held.mode),
      });
    }
    // The parked bill keeps its own rates — don't let the mode-change effect
    // re-price it to the new mode's shelf. The suppression must only engage
    // when the mode actually changes: leaving it set on a same-mode restore
    // silently swallowed the shopkeeper's next genuine retail/wholesale
    // switch, leaving old rates on the bill while the UI showed the new mode.
    if (held.mode !== mode) {
      suppressRepriceRef.current = true;
      setMode(held.mode);
    }
    // The bill goes back to the customer it was built for — restoring into
    // whoever is pinned now re-billed the parked basket to the wrong regular.
    setPinnedCustomerId(
      held.customerId && customers.some((c) => c.id === held.customerId) ? held.customerId : null,
    );
    setCart(restored);
    toast.success(t(`“${held.label}” is back on the counter.`, `“${held.label}” काउन्टरमा फर्कियो।`));
    // A parked bill can outlive its stock — returning it short with no word
    // short-changes the customer at the till.
    if (droppedLines > 0 || shortLines > 0) {
      toast.error(
        [
          droppedLines > 0
            ? t(`${droppedLines} line${droppedLines === 1 ? "" : "s"} left off — no longer on the shelf.`, `${droppedLines} लाइन हटाइयो — सेल्फमा छैन।`)
            : "",
          shortLines > 0
            ? t(`${shortLines} line${shortLines === 1 ? "" : "s"} reduced to what's on the shelf.`, `${shortLines} लाइन सेल्फको मात्रामा घटाइयो।`)
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    }
  }

  function dropHeld(id: string) {
    const held = heldBills.find((h) => h.id === id);
    if (!held) return;
    setHeldBills((prev) => prev.filter((h) => h.id !== id));
    // The parked basket is a half-built bill — one mis-tap on the trash icon
    // used to erase it for good. Keep it recoverable for a few seconds.
    toast(t(`Parked bill “${held.label}” removed.`, `राखेको बिल “${held.label}” हटाइयो।`), {
      duration: 6000,
      action: { label: "Undo", onClick: () => setHeldBills((prev) => [...prev, held]) },
    });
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
      // Every other entry point refuses a product that isn't sold in the
      // current price mode — quick-add used to bill a retail-only item at a
      // wholesale-derived rate.
      if (isSoldInMode(product)) {
        setCart((prev) => [
          ...prev,
          { productId: product.id, quantity: Math.min(1, product.stockQuantity), unitName: product.baseUnit, rate: defaultRate(product, product.baseUnit, mode) },
        ]);
      } else {
        toast.error(
          t(
            `${product.name} is not sold ${mode === "wholesale" ? "at wholesale" : "at retail"} price — switch mode to add it to the bill.`,
            `${product.name} ${mode === "wholesale" ? "थोक" : "खुद्रा"} दरमा बिक्री हुँदैन — मोड बदलेर बिलमा थप्नुहोस्।`,
          ),
        );
      }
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
  addOneRef.current = addOne;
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
    <div className="mx-auto max-w-[1500px] px-4 pt-4 pb-36 md:px-6 md:pt-5 xl:pb-9">
      {/* Masthead: Store pulse · Search & Scan · Master Retail/Wholesale Toggle */}
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fresh-leaf to-eager-green text-white shadow-md shadow-eager-green/25">
            <ShoppingBasket size={20} />
          </span>
          <div className="min-w-0">
            <p className="font-heading text-sm font-extrabold leading-tight text-slate-900">
              {formatDate(now)}, {formatTime(now)}
            </p>
            <p className="truncate text-xs font-semibold text-slate-500">
              {todayStats.bills} bill{todayStats.bills === 1 ? "" : "s"} today ·{" "}
              <CountUpNpr value={todayStats.cashCollected} className="font-bold text-emerald-600" /> cash in
            </p>
          </div>
        </div>

        {/* Search / scan field — full width on mobile, centre stage on desktop */}
        <div className="relative order-last w-full min-w-0 basis-full lg:order-none lg:basis-auto lg:flex-1 lg:max-w-xl">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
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
            placeholder={t("Scan barcode or type item…", "सामान खोज्नुहोस् वा स्क्यान गर्नुहोस्…")}
            aria-label="Search products or scan a barcode"
            autoComplete="off"
            className={cn(
              "h-11 w-full rounded-xl border border-slate-200 bg-white pr-11 pl-10 text-sm font-semibold text-slate-900 placeholder:font-medium placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none shadow-2xs",
              scanFlash && "border-emerald-500 ring-2 ring-emerald-500/30",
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
              className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={16} />
            </button>
          ) : (
            <div className="absolute top-1/2 right-3 -translate-y-1/2 flex items-center gap-1.5">
              <kbd className="pointer-events-none hidden md:inline-flex h-5 select-none items-center rounded border border-slate-200 bg-slate-50 px-1.5 font-mono text-[11px] font-bold text-slate-400">
                /
              </kbd>
              <button
                type="button"
                aria-label="Scan with camera"
                onMouseDown={(e) => e.preventDefault()}
                onClick={openScanCard}
                className="text-slate-400 hover:text-emerald-600 cursor-pointer"
              >
                <ScanBarcode size={17} />
              </button>
            </div>
          )}

          {searchOpen && !!query.trim() && (
            <div className="absolute top-full right-0 left-0 z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              {searchResults.length === 0 ? (
                <div className="px-3 py-4 text-center">
                  <p className="text-sm font-semibold text-slate-700">Nothing matches “{query.trim()}”.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2 text-xs font-bold"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setQuickAddResumeScan(false);
                      setQuickAdd({ barcode: query.trim() });
                      setQuery("");
                    }}
                  >
                    <Plus size={14} /> Create “{query.trim()}” as a product
                  </Button>
                </div>
              ) : (
                searchResults.map((p, i) => {
                  const isWholesale = mode === "wholesale";
                  const price = isWholesale ? p.wholesalePrice : p.retailPrice;
                  const isDiscounted = isWholesale && p.wholesalePrice < p.retailPrice;
                  return (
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
                        "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors cursor-pointer",
                        i === highlight
                          ? isWholesale
                            ? "bg-indigo-50 text-indigo-950"
                            : "bg-emerald-50 text-emerald-950"
                          : "hover:bg-slate-50",
                      )}
                    >
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", categoryTone(p.category).dot)} />
                      <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">{p.name}</span>
                      <UnitChip product={p} unitName={p.baseUnit} />
                      {isWholesale && (
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-700">
                          Wholesale
                        </span>
                      )}
                      <div className="shrink-0 text-right">
                        {isDiscounted && (
                          <span className="mr-1.5 text-xs text-slate-400 line-through tabular-nums">
                            {formatNPR(p.retailPrice)}
                          </span>
                        )}
                        <span
                          className={cn(
                            "text-sm font-extrabold tabular-nums",
                            isWholesale ? "text-indigo-600" : "text-emerald-700",
                          )}
                        >
                          {formatNPR(price)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Master Pricing Mode Switcher & Quick Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => {
                if (mode !== "retail") {
                  playModeSwitchSound("retail");
                  setMode("retail");
                }
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer",
                mode === "retail"
                  ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/25"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100",
              )}
            >
              <ShoppingBag size={14} />
              <span>{t("Retail", "खुद्रा")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (mode !== "wholesale") {
                  playModeSwitchSound("wholesale");
                  setMode("wholesale");
                }
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer",
                mode === "wholesale"
                  ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/25"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100",
              )}
            >
              <Boxes size={14} />
              <span>{t("Wholesale", "थोक")}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = mode === "retail" ? "wholesale" : "retail";
              playModeSwitchSound(next);
              setMode(next);
            }}
            title="Press F8 to toggle mode"
            className="hidden sm:inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs font-bold text-slate-500 shadow-2xs hover:border-slate-300 hover:text-slate-800 cursor-pointer"
          >
            F8
          </button>
        </div>
      </header>

      {/* Wholesale Mode Master Announcement Banner */}
      {mode === "wholesale" && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-indigo-50/70 to-purple-50/50 p-3 text-indigo-950 animate-in fade-in slide-in-from-top-1 duration-200 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <Boxes size={17} />
            </span>
            <div>
              <p className="text-xs font-black text-indigo-950">
                {t("Wholesale Mode Active — Bulk & carton rates applied", "थोक दर सक्रिय — थोक तथा कार्टन दर लागू भयो")}
              </p>
              <p className="text-[11px] font-semibold text-indigo-700">
                {t("Shelf shows wholesale pricing and discount vs retail rate. Press F8 to switch.", "ताकमा थोक दर तथा खुद्रा बचत देखाइएको छ। खुद्रामा जान F8 थिच्नुहोस्।")}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              playModeSwitchSound("retail");
              setMode("retail");
            }}
            className="border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 font-bold text-xs"
          >
            {t("Switch to Retail", "खुद्रामा जानुहोस्")}
          </Button>
        </div>
      )}

      {/* Mobile view switcher: toggle between Bill review and Products shelf on tablets/phones */}
      <Segmented aria-label="Counter view" className="mb-3 flex h-11 w-full xl:hidden">
        <SegmentedItem type="button" checked={mobileTab === "bill"} onClick={() => setMobileTab("bill")}>
          <ShoppingCart size={15} />
          <span>{t("Current Bill", "चालु बिल")}</span>
          <span
            className={cn(
              "rounded-full px-1.5 py-px text-xs font-bold tabular-nums",
              mobileTab === "bill" ? "bg-white/25 text-white" : "bg-border/70 text-charcoal",
            )}
          >
            {totalLines}
          </span>
        </SegmentedItem>
        <SegmentedItem type="button" checked={mobileTab === "shelf"} onClick={() => setMobileTab("shelf")}>
          <Boxes size={15} />
          <span>{t("Products Shelf", "सामान ताक")}</span>
        </SegmentedItem>
      </Segmented>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(390px,440px)]">
        {/* ── Column 1: Products shelf (Catalog, Quick items, Categories) ── */}
        <main
          className={cn(
            "min-w-0 space-y-4",
            mobileTab !== "shelf" && "hidden xl:block",
          )}
        >
          {quickProducts.length > 0 && (
            <section aria-label="Daily prices">
              <div className="mb-2 flex items-baseline justify-between px-1">
                <h2 className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {mode === "wholesale" ? t("Wholesale Daily Prices", "थोक दैनिक दर") : t("Daily Fast-Moving Prices", "दैनिक मुख्य दर")}
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4">
                {quickProducts.map((p) => (
                  <ProductTile key={`quick-${p.id}`} product={p} mode={mode} onAdd={() => addOneRef.current(p.id)} onEditPrice={() => setPriceEdit(p)} />
                ))}
              </div>
            </section>
          )}

          {categories.length > 0 && (
            <section aria-label="All items">
              <div className="mb-2 flex items-center justify-between px-1">
                <h2 className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                  <Boxes size={14} className="text-slate-400" />
                  {t("All items", "सबै सामान")}
                </h2>
              </div>
              {categories.length > 1 && (
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {["all", ...categories].map((c) => (
                    <Chip
                      key={c}
                      type="button"
                      pressed={category === c}
                      onClick={() => setCategory(c)}
                      className="shrink-0"
                    >
                      {c === "all" ? t("All", "सबै") : c}
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-px text-xs font-bold tabular-nums",
                          category === c ? "bg-white/25 text-white" : "bg-slate-100 text-slate-600",
                        )}
                      >
                        {c === "all" ? categoryCounts.sellable : (categoryCounts.counts.get(c) ?? 0)}
                      </span>
                    </Chip>
                  ))}
                </div>
              )}
              {browseProducts.length === 0 ? (
                <EmptyState
                  icon={<Boxes size={22} />}
                  title="Nothing on this shelf yet"
                  description="No items in this category — add one from Stock, or pick another category."
                  className="py-8"
                />
              ) : (
                <div className="grid max-h-[60vh] grid-cols-2 gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-3 xl:max-h-none xl:overflow-visible xl:grid-cols-3 2xl:grid-cols-4">
                  {browseProducts.map((p) => (
                    <ProductTile key={p.id} product={p} mode={mode} onAdd={() => addOneRef.current(p.id)} onEditPrice={() => setPriceEdit(p)} />
                  ))}
                </div>
              )}
            </section>
          )}

          {workingProducts.length === 0 && (
            <EmptyState
              icon={<Boxes size={22} />}
              title="The shelf is empty"
              description="Add your first item from Stock — or receive a delivery — and it shows up here to tap onto bills."
              className="py-10"
            />
          )}
        </main>

        {/* ── Column 2: The Bill (Sticky receipt register, actions, parked bills) ── */}
        <aside className={cn("min-w-0", mobileTab !== "bill" && "hidden xl:block")}>
          {/* One-tap re-add for the shop's fastest movers — on the phone the
              bill tab used to mean re-scanning items bought over and over. */}
          {quickProducts.length > 0 && (
            <div className="xl:hidden" aria-label={t("One-tap add", "एक थिच्नेमा थप्नुहोस्")}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="px-1 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                  {t("Tap to add", "थिचेर थप्नुहोस्")}
                </h2>
              </div>
              <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {quickProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addOneRef.current(p.id)}
                    disabled={p.stockQuantity <= 0}
                    className="shrink-0 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-2xs transition hover:border-emerald-400 hover:bg-emerald-50 active:scale-95 disabled:opacity-50 cursor-pointer coarse:min-h-11"
                    aria-label={t(`Add 1 ${p.name}`, `${p.name} १ थप्नुहोस्`)}
                  >
                    + {p.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div
            className={cn(
              "overflow-hidden rounded-2xl border bg-white transition-all duration-200 shadow-sm",
              "xl:sticky xl:top-4 xl:flex xl:max-h-[calc(100dvh-5.5rem)] xl:flex-col",
              panMode
                ? "border-amber-300 ring-2 ring-amber-400/30 shadow-md shadow-amber-400/10"
                : mode === "wholesale"
                  ? "border-indigo-400/90 ring-4 ring-indigo-500/10 shadow-lg shadow-indigo-500/10"
                  : "border-slate-200 hover:border-emerald-300/70",
            )}
          >
            {/* Bill header: Dedicated Top Mode Switcher + PAN Invoice & Date */}
            <div
              className={cn(
                "shrink-0 border-b-2 p-3 transition-colors",
                panMode
                  ? "border-amber-200 bg-amber-50/50"
                  : mode === "wholesale"
                    ? "border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-white to-indigo-50/40"
                    : "border-slate-200 bg-white",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Pricing mode switch on the bill */}
                <Segmented aria-label="Pricing mode" className="bg-slate-100">
                  <SegmentedItem
                    type="button"
                    checked={mode === "retail"}
                    onClick={() => {
                      if (mode !== "retail") {
                        playModeSwitchSound("retail");
                        setMode("retail");
                      }
                    }}
                    className="px-3 text-xs"
                  >
                    <ShoppingBag size={14} /> {t("Retail", "खुद्रा")}
                  </SegmentedItem>
                  <SegmentedItem
                    type="button"
                    checked={mode === "wholesale"}
                    onClick={() => {
                      if (mode !== "wholesale") {
                        playModeSwitchSound("wholesale");
                        setMode("wholesale");
                      }
                    }}
                    className={cn("px-3 text-xs", mode === "wholesale" && "bg-indigo-600 hover:bg-indigo-600/90 text-white")}
                  >
                    <Boxes size={14} /> {t("Wholesale", "थोक")}
                  </SegmentedItem>
                </Segmented>

                {/* PAN Invoice toggle */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={panMode}
                    onClick={() => setPanMode(!panMode)}
                    title="Tax invoice for businesses — the bill number is assigned automatically"
                    className={cn(
                      "flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-extrabold transition-all cursor-pointer",
                      panMode
                        ? "border-amber-400 bg-amber-400 text-amber-950 shadow-2xs"
                        : "border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:text-amber-800",
                    )}
                  >
                    <FileText size={14} /> {t("PAN bill", "PAN बिल")}
                  </button>
                  {panMode && (
                    <span
                      className="flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 text-xs font-extrabold tabular-nums text-amber-900"
                      title={
                        nextBillNoFailed
                          ? "Couldn't read the next number just now — the bill still gets its number when the sale completes"
                          : "This bill's number, assigned automatically"
                      }
                    >
                      <span className="text-[10px] font-bold tracking-wider text-amber-700/80 uppercase">No.</span>
                      {nextBillNo ?? (nextBillNoFailed ? "—" : "…")}
                    </span>
                  )}
                </div>
              </div>

              {/* Wholesale Mode Active Badge on Bill */}
              {mode === "wholesale" && (
                <div className="mt-2.5 flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/90 px-3 py-1.5 text-indigo-950 animate-in fade-in duration-150">
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-indigo-600 text-white shadow-2xs">
                      <Boxes size={12} />
                    </span>
                    <span className="text-xs font-extrabold tracking-wide text-indigo-900">
                      {t("WHOLESALE BILL — Bulk pricing applied", "थोक बिल — थोक दर लागू भयो")}
                    </span>
                  </div>
                  <span className="rounded bg-indigo-200/80 px-1.5 py-0.5 text-[10px] font-black text-indigo-900">
                    F8
                  </span>
                </div>
              )}

              {/* Customer Picker */}
              <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2">
                <UserRound size={16} className="shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <CustomerPicker
                    customers={customers}
                    selectedId={pinnedCustomerId}
                    onSelect={(id) => setPinnedCustomerId(id)}
                    allowClear
                    label={t("Bill to", "ग्राहक")}
                  />
                </div>
                {pinnedCustomerId && (
                  <span className="hidden sm:inline-flex items-center rounded-md bg-green-50 px-2 py-0.5 text-xs font-bold text-green-800 border border-green-200">
                    {t("Pinned Regular", "नियमित ग्राहक")}
                  </span>
                )}
              </div>
            </div>

            {/* The bill sheet — scrolls vertically inside the sticky column */}
            <div
              ref={billLinesRef}
              className="max-h-[50vh] min-h-[180px] overflow-auto xl:max-h-none xl:min-h-0 xl:flex-1"
            >
              {totalLines === 0 ? (
                <div className="flex h-[200px] flex-col items-center justify-center gap-2 p-4 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                    <ShoppingCart size={26} />
                  </span>
                  <p className="text-sm font-extrabold text-slate-800">The bill is empty</p>
                  <p className="max-w-[34ch] text-xs leading-relaxed text-slate-500">
                    {t("Scan a barcode or tap any item on the shelf — it lands here as bill row 1.", "बारकोड स्क्यान गर्नुहोस् वा सेल्फको सामान थिच्नुहोस् — बिलको पहिलो लाइन बन्छ।")}
                  </p>
                </div>
              ) : (
                <div className="max-md:overflow-x-auto">
                  <div className="px-3 max-md:min-w-[26rem] md:min-w-[24rem]">
                  <div
                    className={cn(
                      BILL_GRID,
                      "sticky top-0 z-10 -mx-3 border-b px-3 py-2 text-xs font-extrabold tracking-wider uppercase transition-colors",
                      panMode
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : mode === "wholesale"
                          ? "border-indigo-200 bg-indigo-50/90 text-indigo-900"
                          : "border-slate-200 bg-slate-50 text-slate-500",
                    )}
                  >
                    <span className="text-center">{t("S.No", "क्र.स")}</span>
                    <span>{t("Item", "सामान")}</span>
                    <span>{t("Qty", "परिमाण")}</span>
                    <span className="text-right">{mode === "wholesale" ? t("Wholesale Rate", "थोक दर") : t("Rate", "दर")}</span>
                    <span className="text-right">{t("Total", "जम्मा")}</span>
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
                          "border-b border-slate-100 py-2 last:border-0",
                          newLineKeys.has(lineKey) && "animate-in fade-in slide-in-from-bottom-1 duration-200 ease-out",
                          flashLineKey === lineKey &&
                            cn(
                              "-mx-2 rounded-lg px-2 ring-2 transition-colors duration-500",
                              mode === "wholesale"
                                ? "bg-indigo-500/10 ring-indigo-500/60"
                                : "bg-emerald-500/10 ring-emerald-500/60",
                            ),
                        )}
                      >
                        <span className="text-center text-xs font-bold text-slate-400 tabular-nums">{index + 1}</span>
                        <p className="min-w-0 truncate text-sm font-bold text-slate-900" title={line.name}>
                          {line.name}
                        </p>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setQuantity(line.productId, line.unitName, Math.max(0, round2(line.quantity - 1)))}
                            className="flex h-8 w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100 active:scale-90 transition-transform cursor-pointer coarse:h-11 coarse:w-9 coarse:text-sm"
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
                              "h-8 w-9 shrink-0 rounded border border-slate-200 bg-white text-center text-xs font-bold text-slate-900 tabular-nums focus:outline-none",
                              mode === "wholesale" ? "focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30" : "focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30"
                            )}
                          />
                          <button
                            type="button"
                            onClick={() => setQuantity(line.productId, line.unitName, round2(line.quantity + 1))}
                            className="flex h-8 w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100 active:scale-90 transition-transform cursor-pointer coarse:h-11 coarse:w-9 coarse:text-sm"
                            title="Increase quantity by 1"
                            aria-label={`Increase ${line.name} quantity`}
                          >
                            +
                          </button>
                          <Select value={line.unitName} onValueChange={(v) => v && setLineUnit(line.productId, line.unitName, v)}>
                            <SelectTrigger
                              size="sm"
                              aria-label={`Unit for ${line.name}`}
                              className={cn("h-8 min-w-0 flex-1 rounded text-xs", UNIT_TONE_CLASSES[unitTone(product.baseUnit, line.unitName)])}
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
                            "h-8 w-full rounded border border-slate-200 bg-white px-1.5 text-right text-xs font-bold text-slate-900 tabular-nums focus:outline-none",
                            mode === "wholesale" ? "focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30" : "focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30"
                          )}
                        />
                        <div className="text-right">
                          <NprFlow value={line.subtotal} className="text-xs font-black text-slate-900" willChange />
                          {line.factor !== 1 && (
                            <div className="text-[10px] font-medium text-slate-400 tabular-nums">
                              = {formatQuantity(line.baseQuantity)} {line.baseUnit}
                            </div>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${line.name} from the bill`}
                          className="h-8 w-8 text-slate-400 hover:text-destructive coarse:h-11 coarse:w-11"
                          onClick={() => setQuantity(line.productId, line.unitName, 0)}
                        >
                          <Trash2 size={15} />
                        </Button>
                      </div>
                    );
                  })}
                </div>
                </div>
              )}
            </div>

            {/* Footer: summary · total with wholesale savings · actions */}
            <div
              className={cn(
                "shrink-0 border-t-2 bg-white p-3.5 transition-colors",
                panMode
                  ? "border-amber-200"
                  : mode === "wholesale"
                    ? "border-indigo-200 bg-gradient-to-b from-white to-indigo-50/20"
                    : "border-slate-200",
              )}
            >
              <div
                className={cn(
                  "flex items-center justify-between rounded-xl bg-gradient-to-br px-4 py-3 shadow-sm transition-all",
                  panMode
                    ? "from-amber-400 to-amber-500 text-amber-950 shadow-amber-400/25"
                    : mode === "wholesale"
                      ? "from-indigo-600 to-indigo-800 text-white shadow-indigo-600/25 ring-2 ring-indigo-400/30"
                      : "from-emerald-600 to-emerald-700 text-white shadow-emerald-600/25",
                )}
              >
                <div className="flex flex-col">
                  <span className="text-xs font-bold tracking-wider uppercase opacity-90">
                    {mode === "wholesale" ? t("Wholesale Total", "थोक जम्मा") : t("Total", "जम्मा")}
                  </span>
                  {mode === "wholesale" && wholesaleSavings > 0 && (
                    <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-white/20 px-2 py-0.5 text-xs font-black text-white shadow-2xs">
                      🎉 {t("Saving", "बचत")} {formatNPR(wholesaleSavings)} {t("vs retail", "खुद्राभन्दा")}
                    </span>
                  )}
                </div>
                <NprFlow value={cartTotal} className="font-heading text-3xl font-black" willChange />
              </div>
              <div className="mt-2.5 flex gap-2">
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 flex-1 gap-1.5 text-slate-800 font-extrabold border-slate-200 hover:bg-slate-100 cursor-pointer"
                  onClick={holdBill}
                  disabled={totalLines === 0}
                >
                  <Pause size={16} /> {t("Hold bill", "होल्ड")}
                  <kbd className="rounded-md border border-slate-200 bg-slate-100 px-1.5 text-xs font-extrabold text-slate-500">F4</kbd>
                </Button>
                <Button
                  variant={mode === "wholesale" ? "wholesale" : "default"}
                  size="lg"
                  className={cn(
                    "h-12 flex-1 gap-1.5 font-black text-white text-base shadow-md cursor-pointer",
                    mode === "wholesale" && "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/25",
                  )}
                  onClick={() => setCheckoutOpen(true)}
                  disabled={totalLines === 0}
                >
                  <Check size={18} /> {mode === "wholesale" ? t("Wholesale Pay", "थोक भुक्तानी") : t("Checkout", "भुक्तानी")}
                  <kbd className="rounded-md border border-white/25 px-1.5 text-xs font-extrabold">F2</kbd>
                </Button>
              </div>
            </div>
          </div>

          {/* Parked customers — bills held mid-build */}
          {heldBills.length > 0 && (
            <section className="mt-4" aria-label="Parked customers">
              <h2 className="mb-2 flex items-center gap-1.5 px-1 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                <Pause size={13} /> {t("Parked customers", "रोकिएका ग्राहक")} ({heldBills.length})
              </h2>
              <div className="space-y-2 xl:max-h-44 xl:overflow-y-auto xl:pr-0.5">
                {heldBills.map((held) => (
                  <div
                    key={held.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{held.label}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500">
                        <span className="font-extrabold text-slate-900">{formatNPR(held.total)}</span>
                        <span>·</span>
                        {held.mode === "wholesale" ? (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-xs font-semibold text-indigo-700 border border-indigo-200/60">
                            {t("Wholesale", "थोक")}
                          </span>
                        ) : (
                          <span className="rounded bg-green-50 px-1.5 py-0.5 text-xs font-semibold text-green-800 border border-green-200/60">
                            {t("Retail", "खुद्रा")}
                          </span>
                        )}
                        <span>·</span>
                        <span>{formatTime(new Date(held.heldAt))}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button variant="outline" size="sm" className="gap-1 font-bold text-xs" onClick={() => restoreHeld(held.id)}>
                        <RotateCcw size={13} /> {t("Bring back", "फिर्ता")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Drop parked bill ${held.label}`}
                        className="hover:text-destructive"
                        onClick={() => dropHeld(held.id)}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      {/* Floating scan button — parked in the bottom-right corner on every
          screen; on mobile it rides above the fixed tab bar. Below xl it
          steps aside while the bill tab is up: a scan belongs on the shelf
          tab, and the button used to sit on top of the bill's Checkout. */}
      {!checkoutOpen && !scanOpen && !quickAdd && !priceEdit && (
        <button
          type="button"
          aria-label="Scan a barcode with the camera"
          title="Scan barcode"
          onClick={openScanCard}
          className={cn(
            "fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] xl:right-6 xl:bottom-6 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-eager-green bg-white text-eager-green shadow-xl shadow-charcoal/20 transition hover:scale-105 hover:bg-eager-green hover:text-white active:scale-95 sm:h-14 sm:w-14",
            mobileTab === "bill" && "max-xl:hidden",
          )}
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
        paymentQrDataUrl={paymentQrDataUrl}
        receiptWidthMm={receiptWidthMm}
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
                "flex items-center gap-1.5 truncate text-xs font-extrabold tracking-wider uppercase transition-colors hover:text-eager-green",
                totalLines === 0 ? "text-pencil-gray/70" : "text-pencil-gray",
              )}
            >
              <span>
                {totalLines === 0
                  ? t("Bill is empty", "बिल खाली छ")
                  : `${totalLines} ${t("lines", "लाइन")} · ${formatQuantity(cartCount)} ${t("qty", "परिमाण")}`}
              </span>
              {mobileTab !== "bill" && totalLines > 0 && (
                <span className="rounded bg-eager-green/10 px-1.5 py-0.5 text-xs font-bold text-eager-green">
                  {t("View bill", "बिल हेर्नुहोस्")}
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
              <Pause /> {t("Hold", "राख्नुहोस्")}
            </Button>
            <Button
              variant="default"
              size="lg"
              className="h-12 flex-1 justify-between gap-2 px-4"
              onClick={() => setCheckoutOpen(true)}
              disabled={totalLines === 0}
            >
              <span className="flex items-center gap-1.5">
                <Check /> {t("Checkout", "भुक्तानी")}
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
/* Memoized on product+mode: a keystroke in a bill cell re-renders the counter,
   and the shelf (hundreds of tiles) must not re-render with it. The callbacks
   are excluded from the comparison because they dispatch through refs, so a
   tile that skips a re-render still reaches the freshest cart logic. */
const ProductTile = memo(function ProductTile({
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
  const isWholesale = mode === "wholesale";
  const price = isWholesale ? product.wholesalePrice : product.retailPrice;
  const isDiscounted = isWholesale && product.wholesalePrice < product.retailPrice;
  const isRetailOnly = product.sellAs === "RETAIL";

  return (
    <div
      className={cn(
        "group relative flex flex-col justify-between rounded-xl border p-3 transition-all text-left select-none",
        out
          ? "opacity-50 cursor-not-allowed bg-slate-50 border-slate-200"
          : isWholesale
            ? "cursor-pointer border-indigo-200/90 bg-indigo-50/15 hover:-translate-y-0.5 hover:border-indigo-500 hover:bg-white hover:ring-2 hover:ring-indigo-500/20 hover:shadow-md active:scale-[0.98]"
            : "cursor-pointer border-slate-200 bg-white hover:-translate-y-0.5 hover:border-emerald-500 hover:ring-2 hover:ring-emerald-500/20 hover:shadow-md active:translate-y-0 active:scale-[0.98]",
      )}
    >
      {/* The whole tile is one real button, and the edit pencil is its sibling —
          an interactive control nested inside another confused screen readers
          and fired the outer handler on some activations. */}
      {!out && (
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add 1 ${product.name} to bill`}
          className="absolute inset-0 z-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        />
      )}
      <div className="pointer-events-none relative z-10 flex items-start justify-between gap-1">
        <span className="flex min-w-0 flex-1 items-start gap-1.5">
          <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", categoryTone(product.category).dot)} />
          <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-bold text-slate-900">
            {product.name?.trim() || "—"}
          </span>
        </span>
        <button
          type="button"
          onClick={onEditPrice}
          title={`Fix ${product.name}'s shelf rate`}
          aria-label={`Fix ${product.name}'s rate`}
          className="pointer-events-auto relative z-20 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Pencil size={12} className="opacity-60 transition-opacity group-hover:opacity-100" />
        </button>
      </div>

      <div className="pointer-events-none relative z-10 mt-3 flex items-end justify-between gap-1.5 border-t border-slate-100 pt-2">
        <div className="flex flex-wrap items-center gap-1">
          <UnitChip product={product} unitName={product.baseUnit} />
          {isWholesale && isRetailOnly && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200">
              Retail only
            </span>
          )}
          {isWholesale && !isRetailOnly && (
            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-black text-indigo-700 border border-indigo-200/80">
              Wholesale
            </span>
          )}
        </div>
        <div className="flex flex-col items-end">
          {isDiscounted && (
            <span className="text-[11px] font-semibold text-slate-400 line-through tabular-nums leading-none mb-0.5">
              {formatNPR(product.retailPrice)}
            </span>
          )}
          <NprFlow
            value={price}
            className={cn(
              "text-base font-black tabular-nums leading-tight",
              isWholesale ? "text-indigo-600" : "text-slate-900",
            )}
          />
        </div>
      </div>

      {out ? (
        <Badge variant="destructive" className="pointer-events-none absolute top-2 right-8 px-1.5 text-xs">
          Out
        </Badge>
      ) : product.stockQuantity <= product.lowStockAt ? (
        <Badge variant="warning" className="pointer-events-none absolute top-2 right-8 px-1.5 text-xs">
          Low ({product.stockQuantity})
        </Badge>
      ) : null}
    </div>
  );
}, (a, b) => a.product === b.product && a.mode === b.mode);
