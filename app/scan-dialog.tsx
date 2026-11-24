"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Camera, CameraOff, CheckCircle2, Flashlight, FlashlightOff, FlipHorizontal2, Loader2, Maximize2, Minimize2, Pause, ScanBarcode, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCameraSupport } from "@/hooks/use-camera-support";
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
/**
 * Camera barcode scanning. Two engines:
 *  - native `BarcodeDetector` (Android Chrome — fast and reliable for EAN barcodes)
 *  - html5-qrcode fallback (desktop Firefox, iOS Safari)
 *
 * Two shapes, one scanner:
 *  - `inline` (the counter): a floating scan station that stays on screen and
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
  /** Render as a floating scan station instead of a modal. */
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
  const regionId = useId();
  const [attempt, setAttempt] = useState(0);
  const [frontCamera, setFrontCamera] = useState(true);
  const [mirrorOverride, setMirrorOverride] = useState<boolean | null>(null);
  const mirrored = mirrorOverride ?? frontCamera;
  useEffect(() => { try { const saved = localStorage.getItem("kirana:camera-preview-mirrored"); if (saved !== null) setMirrorOverride(saved === "true"); } catch {} }, []);
  function flipPreview() { setMirrorOverride(!mirrored); try { localStorage.setItem("kirana:camera-preview-mirrored", String(!mirrored)); } catch {} }


  // Stable per-mount: is the camera API reachable at all, and which engine?
  const { secure, engine } = useCameraSupport();

  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
  const [error, setError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [addedCount, setAddedCount] = useState(0);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  // The barcode the lens is currently on — even if it already added — so the
  // shopkeeper can see the scanner is alive and knows a repeat needs a lift-out.
  const [frameCode, setFrameCode] = useState<string | null>(null);

  const stationRef = useRef<HTMLDivElement>(null);
  const [minimized, setMinimized] = useState(false);
  useEffect(() => {
    try { setMinimized(localStorage.getItem("milan-grocery:scan-card-minimized") === "true"); } catch {}
  }, []);

  const toggleMinimized = useCallback((next: boolean) => {
    setMinimized(next);
    requestAnimationFrame(() => stationRef.current?.querySelector<HTMLButtonElement>(next ? '[data-scan-toggle="expand"]' : '[data-scan-toggle="minimize"]')?.focus({ preventScroll: true }));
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
        : t("Camera access needs HTTPS. Open Phone setup in Settings, or type a barcode below.", "क्यामेराका लागि HTTPS चाहिन्छ। सेटिङमा फोन सेटअप खोल्नुहोस् वा तल बारकोड लेख्नुहोस्।"),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camOn, secure]);

  // Start / stop the camera for the chosen engine.
  useEffect(() => {
    if (!camOn || !secure || !engine) return;
    let cancelled = false;
    let stopFallback: (() => void) | undefined;
    setStatus("starting");
    setError(null);
    const deadline = window.setTimeout(() => {
      cancelled = true;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      stopFallback?.();
      setStatus("error");
      setError("Camera did not respond. Check camera permission, then try again or type a barcode.");
    }, 15000);
    async function waitForPreview() {
      for (let tries = 0; tries < 75 && !cancelled; tries++) {
        if (engine === "native" ? videoRef.current : document.getElementById(regionId)) return;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      throw new Error("Camera preview is unavailable");
    }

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
        await waitForPreview();
        if (cancelled) return;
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
          if (!video) { stream.getTracks().forEach(track => track.stop()); throw new Error("Camera preview is unavailable"); }
          video.srcObject = stream;
          await video.play();
          if (cancelled) return;

          const track = stream.getVideoTracks()[0];
          setFrontCamera(track.getSettings().facingMode !== "environment");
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
            // Format probing is optional — the defaults cover real barcodes.
          }
          if (cancelled) return;
          const detector = new (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector({
            formats,
          });

          window.clearTimeout(deadline);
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
          const scanner = new Html5Qrcode(regionId, { verbose: false });
          const start = scanner.start(
            { facingMode: "environment" },
            // No qrbox on purpose: the WHOLE frame decodes, so a barcode
            // anywhere in view is read — no more "it only scans the middle".
            { fps: 12, disableFlip: true },
            (decodedText) => {
              if (!cancelled) handleDetection(decodedText);
            },
            () => {
              if (!cancelled) handleMiss();
            },
          );
          stopFallback = () => { void start.then(() => scanner.stop()).then(() => scanner.clear()).catch(() => {}); };
          await start;
          if (cancelled) return;
          setFrontCamera(scanner.getRunningTrackSettings().facingMode !== "environment");
          window.clearTimeout(deadline);
          setStatus("scanning");
        }
      } catch (err) {
        if (cancelled) return;
        window.clearTimeout(deadline);
        streamRef.current?.getTracks().forEach(track => track.stop());
        streamRef.current = null;
        stopFallback?.();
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
      window.clearTimeout(deadline);
      noteFrame(null);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      torchTrackRef.current = null;
      stopFallback?.();
      const stream = streamRef.current;
      streamRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camOn, secure, engine, acceptCode, noteFrame, regionId, attempt]);

  async function toggleTorch() {
    const track = torchTrackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      // `torch` is not in the standard TS constraint set yet.
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch {
      toast.error(t("This camera does not support the torch.", "यो क्यामेरामा टर्च उपलब्ध छैन।"));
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
      if (inline && e.ctrlKey && e.shiftKey && e.code === "KeyB" && !e.repeat) {
        e.preventDefault();
        toggleMinimized(!minimized);
        return;
      }
      if (e.key === "Escape") {
        done();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, done, inline, minimized, toggleMinimized]);

  // ── Shared view (video / live overlays) ───────────────────────────────
  const view = (
    <div
      data-mirrored={mirrored}
      className={cn(
        "camera-preview relative overflow-hidden rounded-lg bg-surface-muted",
        !inline && camOn && status === "scanning" && "ring-2 ring-brand/70",
      )}
    >
      {engine === "native" ? (
        <video
          ref={setVideoRef}
          playsInline
          muted
          autoPlay
          className={cn("aspect-[4/3] w-full object-cover", justAdded && "ring-4 ring-inset ring-brand")}
        />
      ) : (
        <div
          id={regionId}
          className={cn("min-h-[200px] w-full [&_video]:w-full", justAdded && "ring-4 ring-inset ring-brand")}
        />
      )}

      {!camOn && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-muted text-ink-muted">
          <CameraOff className="opacity-70" />
          <p className="text-sm">{t("Scanner parked", "स्क्यानर बन्द छ")}</p>
        </div>
      )}

      {camOn && status === "starting" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-muted text-ink-muted">
          <Loader2 className="animate-spin" />
          <p className="text-sm">{t("Starting camera…", "क्यामेरा खुल्दै…")}</p>
        </div>
      )}

      {camOn && status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center bg-surface-muted text-ink-muted">
          <CameraOff className="opacity-70" />
          <p role="alert" className="text-sm leading-relaxed">{error}</p>
          {secure && <Button type="button" variant="secondary" size="sm" onClick={() => setAttempt(value => value + 1)}>Try camera again</Button>}
          {engine && !secure && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                window.location.href = `https://${window.location.hostname}:3443`;
              }}
              className="mt-2 text-xs font-bold"
            >
              {t("Switch to HTTPS Scanner (:3443)", "HTTPS क्यामेरा मोड खोल्नुहोस् (:3443)")}
            </Button>
          )}
        </div>
      )}

      {camOn && status === "scanning" && (
        <>
          {/* Aim hint — the whole frame decodes; the band is just a guide. */}
          <div className="pointer-events-none absolute inset-x-6 top-1/2 h-24 -translate-y-1/2 rounded-lg border border-camera-ink/50" />
          {!inline && !frameCode && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
              <span className="rounded-full bg-camera/55 px-3 py-1 text-xs font-semibold text-camera-ink/90 backdrop-blur-sm">
                {t("Point the camera at any barcode", "बारकोडतर्फ क्यामेरा देखाउनुहोस्")}
              </span>
            </div>
          )}
          {hasTorch && (
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              aria-label={torchOn ? t("Turn torch off", "टर्च बन्द गर्नुहोस्") : t("Turn torch on", "टर्च खोल्नुहोस्")}
              onClick={toggleTorch}
              className="absolute top-2 right-2"
            >
              {torchOn ? <FlashlightOff /> : <Flashlight />}
            </Button>
          )}
          {/* Live "what's in frame" strip — proves the scanner is looking. */}
          {frameCode && <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1.5 bg-camera/55 px-3 py-1.5 text-xs text-camera-ink/90 backdrop-blur-sm">
            <span className={cn("size-2 shrink-0 rounded-full", frameCode ? "animate-pulse bg-accent" : "bg-camera-ink/50")} />
            <span className="font-semibold">{frameCode ? t("Reading", "पढ्दै") : t("Scanning", "स्क्यान हुँदै")}</span>
            {frameCode && (
              <span className="min-w-0 flex-1 truncate font-mono tabular-nums">{labelForCode?.(frameCode) ?? frameCode}</span>
            )}
          </div>
          }
          {/* Just-added confirmation banner. */}
          <div
            className={cn(
              "absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-brand/95 px-3 py-1.5 text-sm font-semibold text-brand-foreground transition-opacity",
              justAdded ? "opacity-100" : "opacity-0",
            )}
          >
            <CheckCircle2 size={15} /> {t("Added", "थपियो")} {justAdded ? labelForCode?.(justAdded) ?? justAdded : ""}
          </div>
        </>
      )}
    </div>
  );

  const footer = (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <ScanBarcode size={14} />
        {addedCount === 0 ? t("Nothing scanned yet", "अझै केही स्क्यान भएको छैन") : t(`${addedCount} ${addedCount === 1 ? "item" : "items"} added`, `${addedCount} सामान थपियो`)}
      </p>
      <Button variant="outline" size="sm" onClick={done}>
        {t("Done", "सकियो")}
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
              <Camera size={18} /> {t("Scan barcode", "बारकोड स्क्यान गर्नुहोस्")}
            </DialogTitle>
            <DialogDescription>
              {status === "error"
                ? t("Camera unavailable on this connection.", "यो जडानमा क्यामेरा उपलब्ध छैन।")
                : t("Scan each item once — it is added to the bill behind this dialog. The dialog stays open for the whole basket.", "हरेक सामान एकपटक स्क्यान गर्नुहोस् — यो यसै डायलगपछाडिको बिलमा थपिन्छ। पूरै झोलाका लागि डायलग खुला रहन्छ।")}
            </DialogDescription>
          </DialogHeader>
          {status === "error" ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col items-center gap-2 rounded-lg bg-muted p-6 text-center text-muted-foreground">
                <CameraOff className="text-muted-foreground/70" />
                <p role="alert" className="text-sm leading-relaxed">{error}</p>
                {secure && <Button type="button" variant="secondary" onClick={() => setAttempt(value => value + 1)}>{t("Try camera again", "क्यामेरा फेरि खोल्नुहोस्")}</Button>}
                {engine && !secure && (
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

  return (
    <div ref={stationRef} role="dialog" aria-label={t("Barcode scanner", "बारकोड स्क्यानर")} data-minimized={minimized} className="scanner-station fixed z-50 overflow-hidden border border-border bg-surface text-ink shadow-float">
      {minimized && <button type="button" data-scan-toggle="expand" aria-label={t("Expand scanner", "स्क्यानर खोल्नुहोस्")} title={t("Open scanner · Ctrl+Shift+B", "स्क्यानर खोल्नुहोस् · Ctrl+Shift+B")} onClick={() => toggleMinimized(false)} className="absolute bottom-0 right-0 z-10 grid size-12 place-items-center rounded-full bg-brand text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"><ScanBarcode className="size-6" aria-hidden="true" />{camOn && status === "scanning" && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full border-2 border-brand bg-accent" />}</button>}
      <div data-scanner-body aria-hidden={minimized || undefined} inert={minimized} className="flex flex-col overflow-y-auto overscroll-contain">
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t("Barcode scanner", "बारकोड स्क्यानर")}</p>
            <p role="status" className="mt-0.5 text-xs text-ink-muted">{!camOn ? t("Paused", "रोकिएको") : status === "scanning" ? t("Scanning", "स्क्यान हुँदै") : status === "starting" ? t("Starting…", "खुल्दै…") : t("Camera unavailable", "क्यामेरा उपलब्ध छैन")}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button type="button" variant="ghost" size="icon-sm" aria-label={camOn ? t("Turn scanner off", "स्क्यानर बन्द गर्नुहोस्") : t("Turn scanner on", "स्क्यानर खोल्नुहोस्")} onClick={() => onActiveChange?.(!camOn)}>{camOn ? <Pause size={16} /> : <Camera size={16} />}</Button>
            <Button type="button" variant="ghost" size="icon-sm" data-scan-toggle="minimize" aria-label={t("Minimize scanner", "स्क्यानर सानो बनाउनुहोस्")} title={t("Minimize · Ctrl+Shift+B", "सानो बनाउनुहोस् · Ctrl+Shift+B")} onClick={() => toggleMinimized(true)}><Minimize2 size={16} /></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t("Collapse scanner", "स्क्यानर बन्द गर्नुहोस्")} onClick={done}><X size={16} /></Button>
          </div>
        </div>
      {view}

      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
        <span className="text-xs text-ink-muted">{addedCount ? `${addedCount} ${t("added", "थपियो")}` : t("Hold a barcode in view", "बारकोड क्यामेरामा देखाउनुहोस्")}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("Flip camera preview", "क्यामेरा पूर्वावलोकन पल्टाउनुहोस्")} aria-pressed={mirrored} title={t("Reverse preview direction", "पूर्वावलोकन दिशा उल्टाउनुहोस्")} onClick={flipPreview}><FlipHorizontal2 className="size-4" /></Button>
      </div>
      <details open={status === "error" ? true : undefined} className="mt-auto border-t border-border px-3 py-2">
      <summary className="min-h-8 cursor-pointer rounded-control py-1.5 text-xs font-medium text-ink-muted focus-visible:outline-2 focus-visible:outline-ring">{t("Enter barcode manually", "बारकोड आफै लेख्नुहोस्")}</summary>
      <form
        onSubmit={submitManual}
        className="flex items-center gap-2 py-2"
      >
        <Input
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          inputMode="numeric"
          placeholder={t("Type a barcode…", "बारकोड टाइप गर्नुहोस्…")}
          aria-label={t("Type a barcode", "बारकोड टाइप गर्नुहोस्")}
          className="h-9 flex-1 text-sm"
        />
        <Button type="submit" variant="outline" size="sm" disabled={!manualCode.trim()}>
          {t("Add", "थप्नुहोस्")}
        </Button>
      </form>
      </details>
      </div>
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
