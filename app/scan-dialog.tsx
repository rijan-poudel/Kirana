"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, CheckCircle2, Flashlight, FlashlightOff, Loader2, Maximize2, Minimize2, Pause, ScanBarcode, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

type BarcodeDetectorLike = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

/** 1D + QR formats a grocery shop actually meets on shelves. */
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

/** A barcode must leave the frame for this long before the same code adds again. */
const REPRESENCE_DELAY_MS = 600;
/** Where the floating scan card parks by default (bottom-right, clear of the bill + mobile bar). */
const CARD_STORAGE_KEY = "milan-grocery:scan-card-pos";
const CARD_WIDTH = 300;

type CardPos = { x: number; y: number };

/**
 * Camera barcode scanning. Two engines:
 *  - native `BarcodeDetector` (Android Chrome — fast and reliable for EAN barcodes)
 *  - html5-qrcode fallback (desktop Firefox, iOS Safari)
 *
 * Two shapes, one scanner:
 *  - `inline` (the counter): a floating, draggable card that stays on screen and
 *    keeps the camera running so the shopkeeper scans a whole basket without
 *    re-opening anything. It shows what it's looking at and what just added.
 *  - modal (inventory): the classic full dialog that captures one code.
 *
 * IMPORTANT: cameras only exist in secure contexts. Over the shop WiFi the
 * phone must use the https:// address printed by `npm run phone` — over plain
 * http:// `navigator.mediaDevices` doesn't exist at all.
 */
export default function ScanDialog({
  open,
  onOpenChange,
  onDetected,
  initialPresence,
  labelForCode,
  inline = false,
  active = false,
  onDeactivate,
  onActiveChange,
}: {
  /** Modal: visible? Inline: the floating card is shown at all. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (code: string) => void;
  /** Seed the presence guard so this code is treated as "still in frame" until
   *  it physically leaves and returns after REPRESENCE_DELAY_MS. Prevents a
   *  just-added item from immediately re-triggering when the camera resumes. */
  initialPresence?: string | null;
  /** Maps a scanned code to a friendlier label (e.g. the product name) so the
   *  live readout says what the lens is on instead of a bare barcode. */
  labelForCode?: (code: string) => string | null;
  /** Render as a floating, draggable card instead of a modal. */
  inline?: boolean;
  /** Inline: is the camera actually on (the card can be shown while parked). */
  active?: boolean;
  /** Inline: called by the card's camera on/off toggle. */
  onActiveChange?: (active: boolean) => void;
  /** Inline: called by the card's "Done" (collapse) button. */
  onDeactivate?: () => void;
}) {
  const { t } = useLanguage();
  // The camera runs when the modal is open, or (inline) when the card is shown
  // and the shopkeeper has switched the scanner on.
  const camOn = open && (inline ? active : true);

  // Stable per-mount: is the camera API reachable at all, and which engine?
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
  const [error, setError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [isFrontCamera, setIsFrontCamera] = useState(false);
  const [addedCount, setAddedCount] = useState(0);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  // The barcode the lens is currently on — even if it already added — so the
  // shopkeeper can see the scanner is alive and knows a repeat needs a lift-out.
  const [frameCode, setFrameCode] = useState<string | null>(null);

  // Minimal PiP mode: small floating camera box without cluttering text/forms
  const [minimized, setMinimized] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem("milan-grocery:scan-card-minimized") === "true";
    } catch {
      return false;
    }
  });

  const toggleMinimized = useCallback((next: boolean) => {
    setMinimized(next);
    try {
      window.localStorage.setItem("milan-grocery:scan-card-minimized", String(next));
    } catch {
      /* ignore */
    }
  }, []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const setVideoRef = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
      el.play().catch(() => {});
    }
  }, []);
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const rafRef = useRef<number>(0);
  const torchTrackRef = useRef<MediaStreamTrack | null>(null);
  // Barcode presence tracking — see REPRESENCE_DELAY_MS above.
  const seenRef = useRef<{ code: string; absentAt: number }>({ code: "", absentAt: 0 });
  const frameRef = useRef<string | null>(null);
  // Consecutive empty frames before the "in frame" readout drops back to
  // "Scanning" — keeps the strip from flicker-flickering on a shaky lens.
  const missCountRef = useRef(0);
  const justAddedTimer = useRef<number | null>(null);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  // A short blip + nudge on every add — the shopkeeper can feel a successful
  // scan without looking, and a dead scanner is obvious by silence.
  const audioCtxRef = useRef<AudioContext | null>(null);
  const beep = useCallback(() => {
    try {
      navigator.vibrate?.(35);
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      audioCtxRef.current ??= new Ctor();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 1250;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.13);
    } catch {
      /* no audio on this device — the visual cue is enough */
    }
  }, []);

  // ── Draggable card position (inline only) ─────────────────────────────
  const [cardPos, setCardPos] = useState<CardPos | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);

  const acceptCode = useCallback(
    (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      seenRef.current = { code, absentAt: 0 };
      setAddedCount((c) => c + 1);
      setJustAdded(code);
      if (justAddedTimer.current) window.clearTimeout(justAddedTimer.current);
      justAddedTimer.current = window.setTimeout(() => setJustAdded(null), 1100);
      beep();
      onDetectedRef.current(code);
    },
    [beep],
  );

  /** Update the "in frame" readout only when it actually changes. */
  const noteFrame = useCallback((code: string | null) => {
    if (frameRef.current === code) return;
    frameRef.current = code;
    setFrameCode(code);
  }, []);

  // Reset the session each time the camera turns on.
  useEffect(() => {
    if (!camOn) return;
    seenRef.current = initialPresence
      ? { code: initialPresence.trim(), absentAt: Date.now() }
      : { code: "", absentAt: 0 };
    noteFrame(null);
    setAddedCount(0);
    setJustAdded(null);
    setManualCode("");
    setTorchOn(false);
    setHasTorch(false);
    setStatus(secure ? "starting" : "error");
    setError(
      secure
        ? null
        : [
            t("The camera is hidden by the browser on http:// addresses.", "http:// ठेगानामा ब्राउजरले क्यामेरा लुकाउँछ।"),
            "",
            t("Fix: on the shop computer run  npm run phone  and open the https://…:3443", "समाधान: सपिङ कम्प्युटरमा  npm run phone  चलाउनुहोस् र https://…:3443 खोल्नुहोस्"),
            t("address it prints (accept the one-time certificate warning).", "(एकपटकको सर्टिफिकेट चेतावनी स्वीकार गर्नुहोस्।)"),
            t("Billing keeps working on the http:// address — only the camera needs https.", "http:// मा बिलिङ चल्छ — क्यामेरालाई मात्र https चाहिन्छ।"),
          ].join("\n"),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camOn, secure]);

  // Load a saved card position once. Clamp it to the current viewport — a
  // position saved on a bigger screen (or an attached monitor) used to park
  // the card entirely off-window with no way to reach it.
  useEffect(() => {
    if (!inline) return;
    try {
      const raw = window.localStorage.getItem(CARD_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw) as CardPos;
        if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
          const x = Math.min(Math.max(4, p.x), Math.max(4, window.innerWidth - CARD_WIDTH - 4));
          const y = Math.min(Math.max(4, p.y), Math.max(4, window.innerHeight - 240 - 4));
          setCardPos({ x, y });
        }
      }
    } catch {
      /* ignore a corrupt position */
    }
  }, [inline]);

  // Start / stop the camera for the chosen engine.
  useEffect(() => {
    if (!camOn || !secure || !engine) return;
    let cancelled = false;

    function handleDetection(code: string) {
      missCountRef.current = 0;
      noteFrame(code);
      const seen = seenRef.current;
      if (seen.code === code) {
        // Left the frame long enough to count as a fresh scan of the same item?
        if (seen.absentAt > 0 && Date.now() - seen.absentAt >= REPRESENCE_DELAY_MS) {
          acceptCode(code);
          return;
        }
        // Same barcode still in front of the lens — wait until it leaves view.
        seen.absentAt = 0;
        return;
      }
      acceptCode(code);
    }
    function handleMiss() {
      // A barcode is often only visible in some frames — wait a few empty
      // frames before declaring it left, so the readout doesn't flicker.
      missCountRef.current += 1;
      if (missCountRef.current >= 5) noteFrame(null);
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
          const video = videoRef.current;
          if (!video) return;
          video.srcObject = stream;
          await video.play().catch(() => {});

          const track = stream.getVideoTracks()[0];
          torchTrackRef.current = track;
          const capabilities = track.getCapabilities?.() as { torch?: boolean } | undefined;
          if (capabilities?.torch) setHasTorch(true);
          const settings = track.getSettings?.() as { facingMode?: string } | undefined;
          setIsFrontCamera(settings?.facingMode === "user");

          let formats = PREFERRED_FORMATS;
          try {
            const supported = await (
              window as unknown as { BarcodeDetector: { getSupportedFormats: () => Promise<string[]> } }
            ).BarcodeDetector.getSupportedFormats();
            const usable = PREFERRED_FORMATS.filter((f) => supported.includes(f));
            if (usable.length > 0) formats = usable;
          } catch {
            // Format probing is optional — the defaults cover real barcodes.
          }
          const detector = new (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector({
            formats,
          });

          setStatus("scanning");

          // Frame-synced decode loop. requestAnimationFrame keeps decode cadence
          // tied to the display instead of a blind timer; a timestamp guard caps
          // detect() to ~25 attempts/sec and the in-flight flag guarantees we
          // never pile overlapping decodes onto a slow phone.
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
                .catch(() => {
                  // A transient frame decode error is normal — keep scanning.
                })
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
          const scanner = new Html5Qrcode("scan-region", { verbose: false });
          scannerRef.current = scanner;
          await scanner.start(
            { facingMode: "environment" },
            // No qrbox on purpose: the WHOLE frame decodes, so a barcode
            // anywhere in view is read — no more "it only scans the middle".
            { fps: 12 },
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
          setError(
            "Camera permission was denied. Allow camera access for this site (tap the ⓘ or 🔒 icon in the address bar → Permissions → Camera) and try again.",
          );
        } else if (name === "NotFoundError" || name === "OverconstrainedError") {
          setError("No usable camera was found on this device.");
        } else if (name === "NotReadableError") {
          setError("Another app is using the camera. Close it and try again.");
        } else {
          setError("The camera could not start. Try again, or type the barcode below.");
        }
      }
    })();

    return () => {
      cancelled = true;
      noteFrame(null);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      torchTrackRef.current = null;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (scanner) {
        scanner
          .stop()
          .then(() => scanner.clear())
          .catch(() => {});
      }
      const stream = streamRef.current;
      streamRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camOn, secure, engine, acceptCode, noteFrame]);

  async function toggleTorch() {
    const track = torchTrackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      // `torch` is not in the standard TS constraint set yet.
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch {
      toast.error("This camera does not support the torch.");
    }
  }

  function submitManual(event: React.FormEvent) {
    event.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    acceptCode(code);
    setManualCode("");
  }

  const done = useCallback(() => {
    onOpenChange(false);
    onActiveChange?.(false);
    onDeactivate?.();
  }, [onOpenChange, onActiveChange, onDeactivate]);

  const close = useCallback(() => {
    done();
  }, [done]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        done();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, done]);

  // ── Dragging (inline card) ────────────────────────────────────────────
  function startDrag(event: React.PointerEvent) {
    if (!inline) return;
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  function onDragMove(event: React.PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== event.pointerId) return;
    const dx = event.clientX - d.startX;
    const dy = event.clientY - d.startY;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    d.moved = true;
    const w = cardRef.current?.offsetWidth ?? CARD_WIDTH;
    const h = cardRef.current?.offsetHeight ?? 240;
    const x = Math.min(Math.max(4, d.originX + dx), window.innerWidth - w - 4);
    const y = Math.min(Math.max(4, d.originY + dy), window.innerHeight - h - 4);
    setCardPos({ x, y });
  }
  function endDrag() {
    const d = dragRef.current;
    dragRef.current = null;
    if (d?.moved && cardPos) {
      try {
        window.localStorage.setItem(CARD_STORAGE_KEY, JSON.stringify(cardPos));
      } catch {
        /* best effort */
      }
    }
  }

  // ── Shared view (video / live overlays) ───────────────────────────────
  const view = (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg bg-black",
        camOn && status === "scanning" && "ring-2 ring-brand/70",
      )}
    >
      {engine === "native" ? (
        <video
          ref={setVideoRef}
          playsInline
          muted
          autoPlay
          className={cn("aspect-[4/3] w-full object-cover", isFrontCamera && "-scale-x-100", justAdded && "ring-4 ring-inset ring-green-400")}
        />
      ) : (
        <div
          id="scan-region"
          className={cn("min-h-[200px] w-full [&_video]:w-full", isFrontCamera && "[&_video]:-scale-x-100", justAdded && "ring-4 ring-inset ring-green-400")}
        />
      )}

      {!camOn && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white/70">
          <CameraOff className="opacity-70" />
          <p className="text-sm">{t("Scanner parked", "स्क्यानर बन्द छ")}</p>
        </div>
      )}

      {camOn && status === "starting" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
          <Loader2 className="animate-spin" />
          <p className="text-sm">{t("Starting camera…", "क्यामेरा खुल्दै…")}</p>
        </div>
      )}

      {camOn && status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-white/80">
          <CameraOff className="opacity-70" />
          <p className="whitespace-pre-line text-xs leading-relaxed">{error}</p>
          {!secure && typeof window !== "undefined" && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                window.location.href = `https://${window.location.hostname}:3443`;
              }}
              className="mt-2 text-xs font-bold bg-white text-black hover:bg-white/90"
            >
              {t("Switch to HTTPS Scanner (:3443)", "HTTPS क्यामेरा मोड खोल्नुहोस् (:3443)")}
            </Button>
          )}
        </div>
      )}

      {camOn && status === "scanning" && (
        <>
          {/* Aim hint — the whole frame decodes; the band is just a guide. */}
          <div className="pointer-events-none absolute inset-x-6 top-1/2 h-24 -translate-y-1/2 rounded-lg border border-white/50" />
          {!frameCode && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
              <span className="rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur-sm">
                {t("Point the camera at any barcode", "बारकोडतर्फ क्यामेरा देखाउनुहोस्")}
              </span>
            </div>
          )}
          {hasTorch && (
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              aria-label={torchOn ? "Turn torch off" : "Turn torch on"}
              onClick={toggleTorch}
              className="absolute top-2 right-2"
            >
              {torchOn ? <FlashlightOff /> : <Flashlight />}
            </Button>
          )}
          {/* Live "what's in frame" strip — proves the scanner is looking. */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1.5 bg-black/55 px-3 py-1.5 text-xs text-white/90 backdrop-blur-sm">
            <span className={cn("size-2 shrink-0 rounded-full", frameCode ? "animate-pulse bg-green-400" : "bg-white/50")} />
            <span className="font-semibold">{frameCode ? t("Reading", "पढ्दै") : t("Scanning", "स्क्यान हुँदै")}</span>
            {frameCode && (
              <span className="min-w-0 flex-1 truncate font-mono tabular-nums">{labelForCode?.(frameCode) ?? frameCode}</span>
            )}
          </div>
          {/* Just-added confirmation banner. */}
          <div
            className={cn(
              "absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-green-600/90 px-3 py-1.5 text-sm font-semibold text-white transition-opacity",
              justAdded ? "opacity-100" : "opacity-0",
            )}
          >
            <CheckCircle2 size={15} /> Added {justAdded ? labelForCode?.(justAdded) ?? justAdded : ""}
          </div>
        </>
      )}
    </div>
  );

  const footer = (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <ScanBarcode size={14} />
        {addedCount === 0 ? "Nothing scanned yet" : `${addedCount} item${addedCount === 1 ? "" : "s"} added`}
      </p>
      <Button variant="outline" size="sm" onClick={done}>
        Done
      </Button>
    </div>
  );

  // ── Modal shape (inventory) ───────────────────────────────────────────
  if (!inline) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera size={18} /> Scan barcode
            </DialogTitle>
            <DialogDescription>
              {status === "error"
                ? "Camera unavailable on this connection."
                : "Scan each item once — it is added to the bill behind this dialog. The dialog stays open for the whole basket."}
            </DialogDescription>
          </DialogHeader>
          {status === "error" ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col items-center gap-2 rounded-lg bg-muted p-6 text-center text-muted-foreground">
                <CameraOff className="text-muted-foreground/70" />
                <p className="whitespace-pre-line text-sm leading-relaxed">{error}</p>
                {!secure && typeof window !== "undefined" && (
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={() => {
                      window.location.href = `https://${window.location.hostname}:3443`;
                    }}
                    className="mt-3 text-xs font-bold"
                  >
                    {t("Switch to HTTPS Scanner (:3443)", "HTTPS क्यामेरा मोड खोल्नुहोस् (:3443)")}
                  </Button>
                )}
              </div>
              <ManualEntry value={manualCode} onChange={setManualCode} onSubmit={submitManual} />
            </div>
          ) : (
            <>
              {view}
              {footer}
              <ManualEntry value={manualCode} onChange={setManualCode} onSubmit={submitManual} />
            </>
          )}
        </DialogContent>
      </Dialog>
    );
  }

  // ── Inline floating scan station (counter) ────────────────────────────
  if (!open) return null;

  const style = cardPos
    ? ({ left: cardPos.x, top: cardPos.y, right: "auto", bottom: "auto" } as const)
    : undefined;

  // Minimal PiP mode: small floating camera box without cluttering text/forms
  if (minimized) {
    return (
      <div
        ref={cardRef}
        role="dialog"
        aria-label="Barcode scanner"
        style={style}
        className={cn(
          "fixed z-50 flex w-44 sm:w-48 flex-col overflow-hidden rounded-2xl border-2 bg-slate-900 shadow-2xl transition-shadow",
          camOn && status === "scanning"
            ? "border-emerald-500 shadow-emerald-500/25 ring-2 ring-emerald-500/30"
            : "border-slate-700",
          !cardPos && "bottom-20 right-4 xl:bottom-6 xl:right-6",
        )}
      >
        {/* Minimal header bar: acts as drag handle */}
        <div
          onPointerDown={startDrag}
          onPointerMove={onDragMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="flex touch-none items-center justify-between border-b border-white/10 bg-slate-900/95 px-2.5 py-1 select-none cursor-grab active:cursor-grabbing backdrop-blur-md"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={cn("size-2 shrink-0 rounded-full", camOn && status === "scanning" ? "animate-pulse bg-emerald-400" : "bg-slate-500")} />
            <ScanBarcode size={13} className="text-emerald-400 shrink-0" />
            <span className="text-xs font-bold text-slate-300 truncate">Scan</span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            {camOn && hasTorch && (
              <button
                type="button"
                aria-label={torchOn ? "Turn torch off" : "Turn torch on"}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={toggleTorch}
                className="flex h-6 w-6 sm:h-5 sm:w-5 coarse:min-h-8 coarse:min-w-8 items-center justify-center rounded text-slate-400 hover:text-amber-400 cursor-pointer"
              >
                {torchOn ? <FlashlightOff size={12} /> : <Flashlight size={12} />}
              </button>
            )}
            <button
              type="button"
              aria-label="Expand scanner"
              title="Expand scanner"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => toggleMinimized(false)}
              className="flex h-6 w-6 sm:h-5 sm:w-5 coarse:min-h-8 coarse:min-w-8 items-center justify-center rounded text-slate-400 hover:text-white cursor-pointer"
            >
              <Maximize2 size={12} />
            </button>
            <button
              type="button"
              aria-label="Close scanner"
              title="Close scanner"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={done}
              className="flex h-6 w-6 sm:h-5 sm:w-5 coarse:min-h-8 coarse:min-w-8 items-center justify-center rounded text-slate-400 hover:text-rose-400 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {/* Minimal Camera Video — completely clean without any blocking text */}
        <div
          onPointerDown={startDrag}
          onPointerMove={onDragMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="relative overflow-hidden bg-black aspect-[4/3] w-full cursor-grab active:cursor-grabbing touch-none"
        >
          {engine === "native" ? (
            <video
              ref={setVideoRef}
              playsInline
              muted
              autoPlay
              className={cn("h-full w-full object-cover", isFrontCamera && "-scale-x-100", justAdded && "ring-4 ring-inset ring-emerald-400")}
            />
          ) : (
            <div
              id="scan-region-min"
              className={cn("h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover", isFrontCamera && "[&_video]:-scale-x-100", justAdded && "ring-4 ring-inset ring-emerald-400")}
            />
          )}

          {!camOn && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/80 text-white/60">
              <CameraOff size={18} />
            </div>
          )}

          {camOn && status === "starting" && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-white/80">
              <Loader2 size={18} className="animate-spin text-emerald-400" />
            </div>
          )}

          {/* Flash confirmation tag when scanned */}
          {justAdded && (
            <div className="pointer-events-none absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded bg-emerald-600/90 py-0.5 px-1.5 text-xs font-bold text-white shadow-xs animate-in fade-in duration-100">
              <CheckCircle2 size={11} />
              <span className="truncate max-w-[120px]">{labelForCode?.(justAdded) ?? justAdded}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Barcode scanner"
      style={style}
      className={cn(
        "fixed z-50 flex w-[min(20rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border bg-surface dark:bg-surface-elevated text-ink shadow-xl shadow-black/20",
        // Pulsing edge while live so it's obvious at a glance the scanner is on.
        camOn && status === "scanning"
          ? "border-brand"
          : "border-border",
        !cardPos && "bottom-[calc(7rem+env(safe-area-inset-bottom,0px))] right-3 xl:bottom-6",
      )}
    >
      {/* Header — the drag handle */}
      <div
        onPointerDown={startDrag}
        onPointerMove={onDragMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="flex touch-none items-center gap-2 border-b-2 border-border/70 bg-surface px-3 py-2 select-none cursor-grab active:cursor-grabbing"
      >
        <span className={cn("size-2.5 shrink-0 rounded-full", camOn && status === "scanning" ? "animate-pulse bg-brand" : "bg-ink-muted/30")} />
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-extrabold text-ink">
          <ScanBarcode size={16} className="shrink-0 text-brand" />
          {camOn
            ? status === "scanning"
              ? t("Scanning", "स्क्यान हुँदै")
              : status === "starting"
                ? t("Starting…", "खुल्दै…")
                : t("Camera error", "क्यामेरा त्रुटि")
            : t("Scanner parked", "स्क्यानर बन्द छ")}
        </span>
        {camOn && hasTorch && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={torchOn ? "Turn torch off" : "Turn torch on"}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={toggleTorch}
            className="text-ink-muted hover:text-brand"
          >
            {torchOn ? <FlashlightOff size={16} /> : <Flashlight size={16} />}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={camOn ? "Turn scanner off" : "Turn scanner on"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onActiveChange?.(!camOn)}
          className={cn(camOn ? "text-brand hover:text-brand" : "text-ink-muted hover:text-brand")}
        >
          {camOn ? <Pause size={16} /> : <Camera size={16} />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Minimize scanner"
          title="Minimize scanner"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => toggleMinimized(true)}
          className="text-ink-muted hover:text-ink"
        >
          <Minimize2 size={16} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Collapse scanner"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={done}
          className="text-ink-muted hover:text-destructive"
        >
          <X size={16} />
        </Button>
      </div>

      {view}

      {footer}

      <form
        onSubmit={submitManual}
        className="flex items-center gap-2 border-t border-border p-2.5"
      >
        <Input
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          inputMode="numeric"
          placeholder="Type a barcode…"
          aria-label={t("Type a barcode", "बारकोड टाइप गर्नुहोस्")}
          className="h-9 flex-1 text-sm"
        />
        <Button type="submit" variant="outline" size="sm" disabled={!manualCode.trim()}>
          {t("Add", "थप्नुहोस्")}
        </Button>
      </form>
    </div>
  );
}

function ManualEntry({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const { t } = useLanguage();
  return (
    <form onSubmit={onSubmit} className="flex items-center gap-2">
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="numeric"
        placeholder={t("Camera not reading? Type the barcode…", "क्यामेराले पढेन? बारकोड टाइप गर्नुहोस्…")}
        aria-label={t("Type a barcode", "बारकोड टाइप गर्नुहोस्")}
        className="flex-1"
      />
      <Button type="submit" variant="outline" disabled={!value.trim()}>
        Add
      </Button>
    </form>
  );
}
