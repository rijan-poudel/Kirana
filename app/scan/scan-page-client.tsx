"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Barcode,
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  Laptop,
  Loader2,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCameraSupport } from "@/hooks/use-camera-support";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { phoneConnectionUrls } from "@/lib/network-addresses";
import {
  ScanResults,
  type ScannerProduct,
  type RecentScan,
  type DeliveryState,
} from "./scan-results";

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};
type BarcodeDetectorCtor = new (options: {
  formats: string[];
}) => BarcodeDetectorLike;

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

export default function ScanPageClient({
  products,
}: {
  products: ScannerProduct[];
}) {
  const { lang, t } = useLanguage();

  const { secure, engine } = useCameraSupport();

  const [status, setStatus] = useState<"starting" | "scanning" | "error">(
    "starting",
  );
  const [cameraError, setCameraError] = useState<
    "insecure" | "denied" | "missing" | "unavailable" | null
  >(null);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [delivery, setDelivery] = useState<DeliveryState>("local");
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [beamToPc, setBeamToPc] = useState(true);

  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [activeProduct, setActiveProduct] = useState<ScannerProduct | null>(
    null,
  );
  const [recentScans, setRecentScans] = useState<RecentScan[]>([]);
  const [manualCode, setManualCode] = useState("");
  const [totalScannedCount, setTotalScannedCount] = useState(0);

  const scanSequence = useRef(0);
  const soundRef = useRef(soundOn);
  const productsByBarcode = useMemo(
    () =>
      new Map(
        products
          .filter((product) => product.barcode?.trim())
          .map((product) => [product.barcode!.trim(), product]),
      ),
    [products],
  );
  const detectionRef = useRef<(code: string) => void>(() => {});

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const torchTrackRef = useRef<MediaStreamTrack | null>(null);
  const seenRef = useRef<{ code: string; absentAt: number }>({
    code: "",
    absentAt: 0,
  });
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playBeep = useCallback(() => {
    if (!soundRef.current) return;
    try {
      navigator.vibrate?.(40);
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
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
  }, []);

  // Beam scan event to the computer counter via local LAN API
  const beamBarcodeToPc = useCallback(async (code: string) => {
    try {
      const res = await fetch("/api/remote-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcode: code }),
      });
      if (!res.ok) return false;
      const result = await res.json();
      return result.ok === true;
    } catch {
      return false;
    }
  }, []);

  const handleBarcodeDetected = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const id = ++scanSequence.current;
      playBeep();
      seenRef.current = { code, absentAt: 0 };
      const match = productsByBarcode.get(code) ?? null;
      const state: DeliveryState = beamToPc ? "sending" : "local";
      setTotalScannedCount((count) => count + 1);
      setActiveCode(code);
      setActiveProduct(match);
      setDelivery(state);
      setRecentScans((previous) =>
        [
          {
            id,
            code,
            product: match,
            time: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
            delivery: state,
          },
          ...previous,
        ].slice(0, 25),
      );
      if (!beamToPc) return;
      const sent = await beamBarcodeToPc(code);
      const completed = sent ? "sent" : "failed";
      if (scanSequence.current === id) setDelivery(completed);
      setRecentScans((previous) =>
        previous.map((item) =>
          item.id === id ? { ...item, delivery: completed } : item,
        ),
      );
      if (sent)
        toast.success(t("Scan sent to counter", "स्क्यान काउन्टरमा पठाइयो"), {
          id: "remote-scan-status",
          duration: 1800,
        });
      else
        toast.warning(
          t(
            "Scan could not be sent. Check the connection.",
            "स्क्यान पठाउन सकिएन। जडान जाँच्नुहोस्।",
          ),
          { id: "remote-scan-status" },
        );
    },
    [productsByBarcode, playBeep, beamToPc, beamBarcodeToPc, t],
  );

  useLayoutEffect(() => {
    soundRef.current = soundOn;
    detectionRef.current = handleBarcodeDetected;
  }, [handleBarcodeDetected, soundOn]);
  useEffect(
    () => () => {
      void audioCtxRef.current?.close().catch(() => {});
    },
    [],
  );

  // Initialize camera
  useEffect(() => {
    if (!engine) return;
    setStatus("starting");
    setCameraError(null);
    setHasTorch(false);
    setTorchOn(false);
    if (!secure) {
      setStatus("error");
      setCameraError("insecure");
      return;
    }

    let cancelled = false;
    let stopFallback: (() => void) | undefined;
    const deadline = window.setTimeout(() => {
      cancelled = true;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      stopFallback?.();
      setStatus("error");
      setCameraError("unavailable");
    }, 15000);

    function handleDetection(code: string) {
      const seen = seenRef.current;
      if (seen.code === code) {
        if (
          seen.absentAt > 0 &&
          Date.now() - seen.absentAt >= REPRESENCE_DELAY_MS
        ) {
          detectionRef.current(code);
          return;
        }
        seen.absentAt = 0;
        return;
      }
      detectionRef.current(code);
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
          const capabilities = track.getCapabilities?.() as
            | { torch?: boolean }
            | undefined;
          if (capabilities?.torch) setHasTorch(true);

          let formats = PREFERRED_FORMATS;
          try {
            const supported = await (
              window as unknown as {
                BarcodeDetector: {
                  getSupportedFormats: () => Promise<string[]>;
                };
              }
            ).BarcodeDetector.getSupportedFormats();
            const usable = PREFERRED_FORMATS.filter((f) =>
              supported.includes(f),
            );
            if (usable.length > 0) formats = usable;
          } catch {
            /* ignore */
          }

          const detector = new (
            window as unknown as { BarcodeDetector: BarcodeDetectorCtor }
          ).BarcodeDetector({
            formats,
          });

          window.clearTimeout(deadline);
          setStatus("scanning");

          const DETECT_INTERVAL_MS = 40;
          let lastDetect = 0;
          let inFlight = false;
          const loop = (now: number) => {
            if (cancelled) return;
            if (
              !inFlight &&
              now - lastDetect >= DETECT_INTERVAL_MS &&
              videoRef.current?.readyState! >= 2
            ) {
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
          const scanner = new Html5Qrcode("phone-scan-region", {
            verbose: false,
          });
          const start = scanner.start(
            { facingMode: "environment" },
            { fps: 14, disableFlip: true },
            (decodedText) => {
              if (!cancelled) handleDetection(decodedText);
            },
            () => {
              if (!cancelled) handleMiss();
            },
          );
          stopFallback = () => {
            void start
              .then(() => scanner.stop())
              .then(() => scanner.clear())
              .catch(() => {});
          };
          await start;
          if (cancelled) return;
          window.clearTimeout(deadline);
          setStatus("scanning");
        }
      } catch (err) {
        if (cancelled) return;
        window.clearTimeout(deadline);
        setStatus("error");
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || /permission/i.test(String(err))) {
          setCameraError("denied");
        } else if (name === "NotFoundError") {
          setCameraError("missing");
        } else {
          setCameraError("unavailable");
        }
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(deadline);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      torchTrackRef.current = null;
      stopFallback?.();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [secure, engine, cameraAttempt]);

  async function toggleTorch() {
    const track = torchTrackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next }],
      } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch {
      toast.error(
        t(
          "Torch is not available on this camera.",
          "यो क्यामेरामा फ्ल्यास उपलब्ध छैन।",
        ),
      );
    }
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleBarcodeDetected(manualCode.trim());
    setManualCode("");
  }

  const cameraMessage = cameraError
    ? {
        insecure: t(
          "Open the secure phone connection to use the camera. Manual barcode entry still works here.",
          "क्यामेरा प्रयोग गर्न सुरक्षित फोन जडान खोल्नुहोस्। यहाँ बारकोड नम्बर लेख्न भने मिल्छ।",
        ),
        denied: t(
          "Camera access is blocked. Allow Camera in this site’s browser permissions, then try again.",
          "क्यामेराको अनुमति बन्द छ। ब्राउजरमा यो साइटलाई क्यामेराको अनुमति दिएर फेरि प्रयास गर्नुहोस्।",
        ),
        missing: t(
          "No camera was found. You can still enter a barcode below.",
          "क्यामेरा भेटिएन। तल बारकोड नम्बर लेख्न सक्नुहुन्छ।",
        ),
        unavailable: t(
          "The camera could not start. Close other apps using it, then try again.",
          "क्यामेरा खुल्न सकेन। क्यामेरा प्रयोग गर्ने अरू एप बन्द गरेर फेरि प्रयास गर्नुहोस्।",
        ),
      }[cameraError]
    : "";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 text-ink">
      <PageHeader
        title={t("Phone scanner", "फोन स्क्यानर")}
        subtitle={t(
          "Check a product or send its barcode to the shop counter.",
          "सामान जाँच्नुहोस् वा यसको बारकोड पसलको काउन्टरमा पठाउनुहोस्।",
        )}
        icon={<Barcode />}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label={
                soundOn
                  ? t("Mute scan sound", "स्क्यान आवाज बन्द")
                  : t("Enable scan sound", "स्क्यान आवाज खोल्नुहोस्")
              }
              aria-pressed={soundOn}
              onClick={() => setSoundOn((value) => !value)}
            >
              {soundOn ? <Volume2 /> : <VolumeX />}
            </Button>
            <Button variant="outline" render={<Link href="/" />}>
              <ArrowLeft />
              {t("Counter", "काउन्टर")}
            </Button>
          </div>
        }
      />
      <section
        aria-label={t("Scanner mode", "स्क्यानर मोड")}
        className="surface-card space-y-3 p-4"
      >
        <div
          role="group"
          aria-label={t("Scan destination", "स्क्यानको गन्तव्य")}
          className="grid gap-2 sm:grid-cols-2"
        >
          <Button
            variant={beamToPc ? "default" : "outline"}
            aria-pressed={beamToPc}
            onClick={() => setBeamToPc(true)}
          >
            <Laptop />
            {t("Send to counter", "काउन्टरमा पठाउनुहोस्")}
          </Button>
          <Button
            variant={!beamToPc ? "default" : "outline"}
            aria-pressed={!beamToPc}
            onClick={() => setBeamToPc(false)}
          >
            <Search />
            {t("Price check only", "मूल्य जाँच मात्र")}
          </Button>
        </div>
        <p className="text-sm text-ink-muted">
          {beamToPc
            ? t(
                "Keep the counter open on the shop computer to receive scans.",
                "स्क्यान पाउन पसलको कम्प्युटरमा काउन्टर खुला राख्नुहोस्।",
              )
            : t(
                "Look up price and stock without sending anything to the counter.",
                "काउन्टरमा केही नपठाई मूल्य र स्टक हेर्नुहोस्।",
              )}
        </p>
      </section>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <section
            aria-label={t("Barcode camera", "बारकोड क्यामेरा")}
            className="surface-card overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <h2 className="flex items-center gap-2 font-semibold">
                <Camera className="size-4 text-ink-muted" />
                {t("Camera", "क्यामेरा")}
              </h2>
              <Badge variant={status === "scanning" ? "success" : "muted"}>
                {status === "scanning"
                  ? t("Scanning", "स्क्यान हुँदै")
                  : status === "starting"
                    ? t("Starting…", "खुल्दै…")
                    : t("Unavailable", "उपलब्ध छैन")}
              </Badge>
            </div>
            <div
              className={`camera-preview relative w-full overflow-hidden bg-surface-muted ${status === "error" ? "min-h-64" : "aspect-[4/3]"}`}
            >
              {engine === "native" ? (
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full bg-camera object-cover"
                />
              ) : (
                <div
                  id="phone-scan-region"
                  className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover"
                />
              )}
              {status === "starting" && (
                <div
                  role="status"
                  className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface-muted p-5 text-center text-ink-muted"
                >
                  <Loader2 className="size-6 animate-spin" />
                  <p className="text-sm">
                    {t("Starting camera…", "क्यामेरा खुल्दै…")}
                  </p>
                </div>
              )}
              {status === "error" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface-muted p-5 text-center">
                  <CameraOff className="size-7 text-ink-muted" />
                  <p
                    role="status"
                    className="max-w-xs text-sm leading-relaxed text-ink-muted"
                  >
                    {cameraMessage}
                  </p>
                  {cameraError === "insecure" ? (
                    <Button
                      size="sm"
                      onClick={() =>
                        window.location.assign(
                          phoneConnectionUrls(
                            window.location.host,
                            window.location.protocol.replace(":", ""),
                          ).scannerUrl,
                        )
                      }
                    >
                      {t("Open secure scanner", "सुरक्षित स्क्यानर खोल्नुहोस्")}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCameraAttempt((attempt) => attempt + 1)}
                    >
                      <RefreshCw />
                      {t("Try camera again", "क्यामेरा फेरि खोल्नुहोस्")}
                    </Button>
                  )}
                </div>
              )}
              {status === "scanning" && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-6 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-camera-ink/80"
                  />
                  <p className="absolute inset-x-3 bottom-3 rounded-xl bg-camera/70 px-3 py-2 text-center text-xs text-camera-ink">
                    {t(
                      "Point the camera at a barcode",
                      "बारकोडतर्फ क्यामेरा देखाउनुहोस्",
                    )}
                  </p>
                  {hasTorch && (
                    <Button
                      variant="secondary"
                      size="icon"
                      className="absolute top-3 right-3"
                      aria-label={
                        torchOn
                          ? t("Turn torch off", "फ्ल्यास बन्द")
                          : t("Turn torch on", "फ्ल्यास खोल्नुहोस्")
                      }
                      onClick={toggleTorch}
                    >
                      {torchOn ? <FlashlightOff /> : <Flashlight />}
                    </Button>
                  )}
                </>
              )}
            </div>
          </section>
          <form
            onSubmit={handleManualSubmit}
            className="surface-card space-y-2 p-4"
          >
            <label htmlFor="phone-barcode" className="text-sm font-semibold">
              {t("Enter a barcode", "बारकोड लेख्नुहोस्")}
            </label>
            <div className="flex gap-2">
              <Input
                id="phone-barcode"
                aria-label={t("Barcode number", "बारकोड नम्बर")}
                value={manualCode}
                onChange={(event) => setManualCode(event.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder={t("Barcode number", "बारकोड नम्बर")}
                className="min-w-0 flex-1"
              />
              <Button type="submit" disabled={!manualCode.trim()}>
                {t("Scan", "स्क्यान")}
              </Button>
            </div>
          </form>
        </div>
        <ScanResults
          code={activeCode}
          product={activeProduct}
          delivery={delivery}
          history={recentScans}
          count={totalScannedCount}
        />
      </div>
    </div>
  );
}
