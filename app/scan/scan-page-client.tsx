"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Barcode,
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  History,
  Laptop,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language";
import { cn } from "@/lib/utils";
import type { ProductCardData } from "@/lib/types";
import { formatNPR } from "@/lib/format";

type BarcodeDetectorLike = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

const PREFERRED_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "itf",
  "qr_code",
];

const REPRESENCE_DELAY_MS = 650;

interface RecentScan {
  code: string;
  product: ProductCardData | null;
  time: string;
  sentToPc: boolean;
}

export default function ScanPageClient({ products }: { products: ProductCardData[] }) {
  const { lang, t } = useLanguage();

  const [secure] = useState(
    () =>
      typeof window !== "undefined" &&
      window.isSecureContext === true &&
      typeof navigator.mediaDevices?.getUserMedia === "function",
  );

  const [engine] = useState<"native" | "html5" | null>(() => {
    if (typeof window === "undefined") return null;
    return "BarcodeDetector" in window ? "native" : "html5";
  });

  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [beamToPc, setBeamToPc] = useState(true);

  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [activeProduct, setActiveProduct] = useState<ProductCardData | null>(null);
  const [recentScans, setRecentScans] = useState<RecentScan[]>([]);
  const [manualCode, setManualCode] = useState("");
  const [totalScannedCount, setTotalScannedCount] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const rafRef = useRef<number>(0);
  const torchTrackRef = useRef<MediaStreamTrack | null>(null);
  const seenRef = useRef<{ code: string; absentAt: number }>({ code: "", absentAt: 0 });
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playBeep = useCallback(() => {
    if (!soundOn) return;
    try {
      navigator.vibrate?.(40);
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      audioCtxRef.current ??= new Ctor();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 1450;
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.1);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.11);
    } catch {
      /* ignore audio errors */
    }
  }, [soundOn]);

  // Beam scan event to the computer counter via local LAN API
  const beamBarcodeToPc = useCallback(async (code: string) => {
    try {
      const res = await fetch("/api/remote-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcode: code }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }, []);

  const handleBarcodeDetected = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code) return;

      playBeep();
      seenRef.current = { code, absentAt: 0 };
      setTotalScannedCount((c) => c + 1);

      // Find in product database
      const match = products.find((p) => p.barcode && p.barcode.trim() === code);
      setActiveCode(code);
      setActiveProduct(match ?? null);

      let sent = false;
      if (beamToPc) {
        sent = await beamBarcodeToPc(code);
        if (sent) {
          toast.success(
            match
              ? `${match.name} → Beamed to PC Counter!`
              : `Barcode #${code} → Beamed to PC Counter!`,
            { duration: 1800 },
          );
        } else {
          toast.warning("Could not reach PC Counter over network");
        }
      }

      setRecentScans((prev) => [
        {
          code,
          product: match ?? null,
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
          sentToPc: sent,
        },
        ...prev.slice(0, 24),
      ]);
    },
    [products, playBeep, beamToPc, beamBarcodeToPc],
  );

  // Initialize camera
  useEffect(() => {
    if (!secure) {
      setStatus("error");
      setErrorMessage("Camera requires a secure HTTPS connection.");
      return;
    }

    let cancelled = false;

    function handleDetection(code: string) {
      const seen = seenRef.current;
      if (seen.code === code) {
        if (seen.absentAt > 0 && Date.now() - seen.absentAt >= REPRESENCE_DELAY_MS) {
          handleBarcodeDetected(code);
          return;
        }
        seen.absentAt = 0;
        return;
      }
      handleBarcodeDetected(code);
    }

    function handleMiss() {
      if (seenRef.current.code && !seenRef.current.absentAt) {
        seenRef.current.absentAt = Date.now();
      }
    }

    (async () => {
      try {
        if (engine === "native") {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play().catch(() => {});
          }

          const track = stream.getVideoTracks()[0];
          torchTrackRef.current = track;
          const capabilities = track.getCapabilities?.() as { torch?: boolean } | undefined;
          if (capabilities?.torch) setHasTorch(true);

          let formats = PREFERRED_FORMATS;
          try {
            const supported = await (
              window as unknown as { BarcodeDetector: { getSupportedFormats: () => Promise<string[]> } }
            ).BarcodeDetector.getSupportedFormats();
            const usable = PREFERRED_FORMATS.filter((f) => supported.includes(f));
            if (usable.length > 0) formats = usable;
          } catch {
            /* ignore */
          }

          const detector = new (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector({
            formats,
          });

          setStatus("scanning");

          const DETECT_INTERVAL_MS = 40;
          let lastDetect = 0;
          let inFlight = false;
          const loop = (now: number) => {
            if (cancelled) return;
            if (!inFlight && now - lastDetect >= DETECT_INTERVAL_MS && videoRef.current?.readyState! >= 2) {
              const video = videoRef.current!;
              inFlight = true;
              lastDetect = now;
              detector
                .detect(video)
                .then((results) => {
                  if (cancelled) return;
                  if (results.length > 0) handleDetection(results[0].rawValue);
                  else handleMiss();
                })
                .catch(() => {})
                .finally(() => {
                  inFlight = false;
                });
            }
            rafRef.current = requestAnimationFrame(loop);
          };
          rafRef.current = requestAnimationFrame(loop);
        } else {
          const { Html5Qrcode } = await import("html5-qrcode");
          if (cancelled) return;
          const scanner = new Html5Qrcode("phone-scan-region", { verbose: false });
          scannerRef.current = scanner;
          await scanner.start(
            { facingMode: "environment" },
            { fps: 14 },
            (decodedText) => {
              if (!cancelled) handleDetection(decodedText);
            },
            () => {
              if (!cancelled) handleMiss();
            },
          );
          if (cancelled) return;
          setStatus("scanning");
        }
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || /permission/i.test(String(err))) {
          setErrorMessage("Camera permission was denied. Tap the 🔒 icon in the address bar to allow Camera.");
        } else if (name === "NotFoundError") {
          setErrorMessage("No usable camera was found on this phone.");
        } else {
          setErrorMessage("Camera could not start. Please ensure no other app is using it and refresh.");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      torchTrackRef.current = null;
      if (scannerRef.current) {
        scannerRef.current.stop().then(() => scannerRef.current?.clear()).catch(() => {});
        scannerRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [secure, engine, handleBarcodeDetected]);

  async function toggleTorch() {
    const track = torchTrackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch {
      toast.error("Torch not supported on this camera");
    }
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleBarcodeDetected(manualCode.trim());
    setManualCode("");
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-slate-950 text-white pb-10">
      {/* ── Top Header ── */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-800 bg-slate-950/95 px-4 py-3 backdrop-blur-md">
        <Link
          href="/"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft size={16} />
          <span>{lang === "ne" ? "काउन्टर" : "Full POS"}</span>
        </Link>
        <div className="flex items-center gap-2">
          <span className="flex size-2 rounded-full bg-emerald-400 animate-pulse" />
          <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
            <Barcode size={17} className="text-emerald-400" />
            {lang === "ne" ? "बारकोड स्क्यानर" : "Barcode Scanner"}
          </h1>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSoundOn(!soundOn)}
            className="flex size-8 items-center justify-center rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            title={soundOn ? "Mute beep" : "Unmute beep"}
          >
            {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        </div>
      </header>

      {/* ── Mode Banner: Beam to PC vs Standalone ── */}
      <div className="border-b border-slate-800/80 bg-slate-900/60 px-4 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className={cn("flex size-7 items-center justify-center rounded-lg shadow-xs", beamToPc ? "bg-emerald-500/20 text-emerald-400" : "bg-slate-800 text-slate-400")}>
              <Laptop size={15} />
            </div>
            <div>
              <p className="text-xs font-bold leading-none text-white">
                {beamToPc
                  ? lang === "ne"
                    ? "कम्प्युटर बिलमा सिधै पठाउने (सक्रिय)"
                    : "Beam to PC Counter (Active)"
                  : lang === "ne"
                    ? "मूल्य तथा विवरण मात्र हेर्ने"
                    : "Price Check Only"}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {beamToPc
                  ? lang === "ne"
                    ? "स्क्यान गर्दा सिधै पसलको कम्प्युटर बिलमा थपिन्छ"
                    : "Each scan instantly drops onto the PC's live bill"
                  : lang === "ne"
                    ? "सामानको विवरण र स्टक मात्र देखाउँछ"
                    : "Shows details without modifying PC bill"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBeamToPc(!beamToPc)}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer",
              beamToPc
                ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                : "bg-slate-800 text-slate-300 hover:bg-slate-700",
            )}
          >
            {beamToPc ? "ON" : "OFF"}
          </button>
        </div>
      </div>

      {/* ── Camera Viewfinder Container ── */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-black border-b border-slate-800 shadow-inner">
        {engine === "native" ? (
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-full w-full object-cover"
          />
        ) : (
          <div id="phone-scan-region" className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
        )}

        {status === "starting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-slate-300">
            <Loader2 size={24} className="animate-spin text-emerald-400" />
            <p className="text-xs font-semibold">{lang === "ne" ? "क्यामेरा खुल्दै…" : "Starting camera…"}</p>
          </div>
        )}

        {status === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center bg-slate-950/95 text-slate-300">
            <CameraOff size={28} className="text-rose-400" />
            <p className="text-xs leading-relaxed max-w-xs">{errorMessage}</p>
            {!secure && typeof window !== "undefined" && (
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => {
                  window.location.href = `https://${window.location.hostname}:3443/scan`;
                }}
                className="mt-2 text-xs font-bold bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              >
                {t("Open HTTPS Barcode Scanner (:3443)", "HTTPS क्यामेरा मोड खोल्नुहोस् (:3443)")}
              </Button>
            )}
          </div>
        )}

        {status === "scanning" && (
          <>
            {/* Viewfinder Target Reticle */}
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-28 -translate-y-1/2 rounded-2xl border-2 border-emerald-400/80 shadow-[0_0_20px_rgba(52,211,153,0.3)]">
              {/* Laser Line Animation */}
              <div className="absolute inset-x-0 top-1/2 h-0.5 bg-emerald-400 shadow-[0_0_8px_#34d399] opacity-80 animate-pulse" />
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center">
              <span className="rounded-full bg-slate-950/70 px-3 py-1 text-[11px] font-semibold text-slate-300 backdrop-blur-md border border-white/10">
                {lang === "ne" ? "कुनै पनि बारकोडमा देखाउनुहोस्" : "Point camera at any barcode"}
              </span>
            </div>

            {hasTorch && (
              <button
                type="button"
                aria-label={torchOn ? "Torch off" : "Torch on"}
                onClick={toggleTorch}
                className={cn(
                  "absolute top-3 right-3 flex size-9 items-center justify-center rounded-full backdrop-blur-md transition-all cursor-pointer",
                  torchOn ? "bg-amber-400 text-slate-950" : "bg-slate-900/80 text-white hover:bg-slate-800",
                )}
              >
                {torchOn ? <FlashlightOff size={16} /> : <Flashlight size={16} />}
              </button>
            )}
          </>
        )}
      </div>

      {/* ── Active Scanned Result Card ── */}
      <div className="p-4">
        {activeProduct ? (
          <div className="rounded-2xl border border-emerald-500/40 bg-slate-900 p-4 shadow-xl shadow-emerald-950/20 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                    {activeProduct.category}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">#{activeProduct.barcode}</span>
                </div>
                <h2 className="mt-1 text-base font-bold text-white truncate">{activeProduct.name}</h2>
              </div>
              <div className="text-right shrink-0">
                <span className="text-xs text-slate-400 block">{lang === "ne" ? "खुद्रा मूल्य" : "Retail Price"}</span>
                <span className="font-mono text-lg font-extrabold text-emerald-400">
                  {formatNPR(activeProduct.retailPrice)}
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2.5 text-xs">
              <div className="flex items-center gap-3">
                <span className="text-slate-400">
                  {lang === "ne" ? "स्टक:" : "Stock:"}{" "}
                  <strong className={cn(activeProduct.stockQuantity <= (activeProduct.lowStockAt ?? 5) ? "text-amber-400" : "text-slate-200")}>
                    {activeProduct.stockQuantity} {activeProduct.baseUnit}
                  </strong>
                </span>
                {activeProduct.wholesalePrice && (
                  <span className="text-slate-400">
                    {lang === "ne" ? "होलसेल:" : "Wholesale:"}{" "}
                    <strong className="text-slate-200">{formatNPR(activeProduct.wholesalePrice)}</strong>
                  </span>
                )}
              </div>

              {beamToPc && (
                <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                  <CheckCircle2 size={12} />
                  <span>{lang === "ne" ? "कम्प्युटरमा थपियो" : "Sent to PC Bill"}</span>
                </span>
              )}
            </div>
          </div>
        ) : activeCode ? (
          <div className="rounded-2xl border border-amber-500/30 bg-slate-900 p-4 shadow-lg animate-in fade-in">
            <div className="flex items-center gap-2">
              <Package size={18} className="text-amber-400" />
              <div>
                <p className="text-xs font-bold text-white">
                  {lang === "ne" ? "नयाँ बारकोड भेटियो" : "Uncataloged Barcode"}
                </p>
                <p className="font-mono text-sm font-semibold text-amber-300">#{activeCode}</p>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              {lang === "ne"
                ? "यो बारकोड स्टकमा छैन। कम्प्युटरको काउन्टरमा क्विक-एड डायलग खुल्नेछ।"
                : "This barcode is not in your catalog. If PC Counter is open, the Quick Add popup is ready there."}
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-5 text-center text-slate-400">
            <Camera size={24} className="mx-auto mb-1.5 opacity-50" />
            <p className="text-xs font-semibold text-slate-300">
              {lang === "ne" ? "कुनै पनि सामानको बारकोड स्क्यान गर्नुहोस्" : "Ready to scan items"}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {beamToPc
                ? lang === "ne"
                  ? "सामान देखाउनासाथ पसलको कम्प्युटरमा बिल बन्दै जान्छ"
                  : "Scanned items will appear automatically on the shop counter"
                : lang === "ne"
                  ? "सामानको मूल्य र स्टक तुरुन्तै स्क्रिनमा देखिनेछ"
                  : "View item price and stock instantaneously"}
            </p>
          </div>
        )}

        {/* ── Manual Barcode Entry ── */}
        <form onSubmit={handleManualSubmit} className="mt-4 flex gap-2">
          <Input
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            inputMode="numeric"
            placeholder={lang === "ne" ? "बारकोड नम्बर टाइप गर्नुहोस्…" : "Type barcode digits…"}
            className="h-10 border-slate-800 bg-slate-900 text-white placeholder:text-slate-500 text-xs"
          />
          <Button
            type="submit"
            disabled={!manualCode.trim()}
            className="h-10 bg-emerald-500 text-slate-950 hover:bg-emerald-400 font-bold px-4 text-xs"
          >
            {lang === "ne" ? "जाँच" : "Scan"}
          </Button>
        </form>

        {/* ── Scan Session Counter & History ── */}
        <div className="mt-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <History size={14} className="text-slate-400" />
              <span>{lang === "ne" ? "भर्खरै स्क्यान गरिएका सामानहरू" : "Scanned This Session"}</span>
            </div>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-mono font-bold text-slate-400">
              {totalScannedCount} {lang === "ne" ? "वटा" : "items"}
            </span>
          </div>

          <div className="mt-2.5 space-y-1.5">
            {recentScans.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                {lang === "ne" ? "अहिलेसम्म कुनै सामान स्क्यान गरिएको छैन।" : "Nothing scanned yet this session."}
              </p>
            ) : (
              recentScans.map((item, idx) => (
                <div
                  key={`${item.code}-${idx}`}
                  className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-200 truncate">
                      {item.product ? item.product.name : `#${item.code}`}
                    </p>
                    <p className="font-mono text-[10px] text-slate-500">
                      {item.time} {item.product ? `• ${formatNPR(item.product.retailPrice)}` : "• Uncataloged"}
                    </p>
                  </div>
                  {item.sentToPc && (
                    <span className="ml-2 shrink-0 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                      ✓ PC
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
