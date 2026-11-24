"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Camera, CameraOff, FileImage, Flashlight, FlashlightOff, ImagePlus, Loader2, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

type BarcodeDetectorLike = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

/**
 * Bill-QR capture. One dialog, three ways in — all of them deterministic QR
 * decoding, no AI anywhere:
 *  - Camera: native `BarcodeDetector` (Android Chrome) or html5-qrcode fallback.
 *  - Photo: decode a picture already taken of the bill (phone photo, screenshot).
 *  - Paste: the raw QR text, e.g. copied from the vendor's e-bill.
 *
 * The camera stops at the first stable capture; the review dialog takes over.
 */
export default function ScanBillDialog({
  open,
  onOpenChange,
  onCaptured,
  allowPhotoAttachment = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCaptured: (raw: string, photoFile: File | null) => void;
  allowPhotoAttachment?: boolean;
}) {
  const { t } = useLanguage();
  const secure = typeof window !== "undefined" && window.isSecureContext &&
    typeof navigator.mediaDevices?.getUserMedia === "function";
  const regionId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [tab, setTab] = useState("camera");
  const [engine, setEngine] = useState<"native" | "html5">("html5");
  const [cameraElement, setCameraElement] = useState<HTMLElement | null>(null);
  const setCameraRef = useCallback((element: HTMLElement | null) => setCameraElement(element), []);
  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
  const [error, setError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(true);
  const [pasteText, setPasteText] = useState("");

  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const torchTrackRef = useRef<MediaStreamTrack | null>(null);
  const capturedRef = useRef(false);
  const onCapturedRef = useRef(onCaptured);
  onCapturedRef.current = onCaptured;

  const capture = useCallback((raw: string) => {
    const text = raw.trim();
    if (!text || capturedRef.current) return;
    capturedRef.current = true;
    onCapturedRef.current(text, null);
  }, []);

  useEffect(() => {
    if (!open) return;
    capturedRef.current = false;
    setTab("camera");
    setEngine("BarcodeDetector" in window ? "native" : "html5");
    setPasteText("");
    setPhotoError(null);
    setTorchOn(false);
    setHasTorch(false);
    setStatus(secure ? "starting" : "error");
    setError(
      secure
        ? null
        : [
            "The camera is hidden by the browser on http:// addresses.",
            "",
            "Fix: on the shop computer run  npm run phone  and open the https://…:3443",
            "address it prints (accept the one-time certificate warning).",
            "You can still use the Photo and Paste tabs without a camera.",
          ].join("\n"),
    );
  }, [open, secure]);

  // Camera session — same two-engine approach as the counter's barcode scanner.
  useEffect(() => {
    if (!open || !secure || tab !== "camera" || !cameraElement) return;
    if ((engine === "native") !== (cameraElement instanceof HTMLVideoElement)) return;
    let cancelled = false;
    let stopFallback: (() => void) | undefined;
    const deadline = window.setTimeout(() => {
      cancelled = true;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      stopFallback?.();
      setStatus("error");
      setError("Camera did not respond. Try again, or use a photo or pasted code.");
    }, 15000);
    setStatus("starting");
    setError(null);

    (async () => {
      try {
        if (engine === "native") {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          const video = cameraElement as HTMLVideoElement;
          video.srcObject = stream;
          await video.play();
          if (cancelled) return;

          const track = stream.getVideoTracks()[0];
          torchTrackRef.current = track;
          const capabilities = track.getCapabilities?.() as { torch?: boolean } | undefined;
          if (capabilities?.torch) setHasTorch(true);

          const detector = new (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector({
            formats: ["qr_code"],
          });
          window.clearTimeout(deadline);
          setStatus("scanning");

          const DETECT_INTERVAL_MS = 60;
          let lastDetect = 0;
          let inFlight = false;
          const loop = (now: number) => {
            if (cancelled) return;
            if (!inFlight && !capturedRef.current && now - lastDetect >= DETECT_INTERVAL_MS && video.readyState >= 2) {
              inFlight = true;
              lastDetect = now;
              detector
                .detect(video)
                .then((results) => {
                  if (cancelled) return;
                  if (results.length > 0) capture(results[0].rawValue);
                })
                .catch(() => {
                  // Transient frame decode errors are normal.
                })
                .finally(() => {
                  inFlight = false;
                });
            }
            rafRef.current = requestAnimationFrame(loop);
          };
          rafRef.current = requestAnimationFrame(loop);
        } else {
          const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
          if (cancelled) return;
          const scanner = new Html5Qrcode(regionId, { verbose: false, formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE] });
          const start = scanner.start(
            { facingMode: "environment" },
            {
              fps: 10,
              disableFlip: true,
              qrbox: (width, height) => {
                const size = Math.floor(Math.min(width, height) * 0.8);
                return { width: size, height: size };
              },
            },
            (decodedText) => {
              if (!cancelled) capture(decodedText);
            },
            () => {
              // Frame without a QR — ignore.
            },
          );
          stopFallback = () => { void start.then(() => scanner.stop()).then(() => scanner.clear()).catch(() => {}); };
          await start;
          if (cancelled) return;
          window.clearTimeout(deadline);
          setStatus("scanning");
        }
      } catch (err) {
        if (cancelled) return;
        window.clearTimeout(deadline);
        const name = err instanceof DOMException ? err.name : "";
        if (engine === "native" && !["NotAllowedError", "NotReadableError", "NotFoundError"].includes(name)) {
          setEngine("html5");
          return;
        }
        streamRef.current?.getTracks().forEach((track) => track.stop());
        setStatus("error");
        if (name === "NotAllowedError" || /permission/i.test(String(err))) {
          setError("Camera permission was denied. Allow camera access for this site (tap the ⓘ or 🔒 icon in the address bar → Permissions → Camera) and try again.");
        } else if (name === "NotFoundError" || name === "OverconstrainedError") {
          setError("No usable camera was found on this device.");
        } else if (name === "NotReadableError") {
          setError("Another app is using the camera. Close it and try again.");
        } else {
          setError("The camera could not start. Use the Photo or Paste tab instead.");
        }
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(deadline);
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
  }, [open, secure, engine, capture, tab, cameraElement, regionId]);

  async function toggleTorch() {
    const track = torchTrackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch {
      setHasTorch(false);
    }
  }

  /** Decode a QR from an already-taken photo: native detector first, then
   *  html5-qrcode's file scan on the original and a downscaled copy. */
  async function decodePhoto(file: File): Promise<string> {
    if ("BarcodeDetector" in window) {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        try {
          const detector = new (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector({ formats: ["qr_code"] });
          const results = await detector.detect(bitmap);
          if (results.length > 0) return results[0].rawValue;
        } finally {
          bitmap.close?.();
        }
      } catch {
        // Fall through to html5-qrcode.
      }
    }

    const { Html5Qrcode } = await import("html5-qrcode");
    const holder = document.createElement("div");
    holder.id = `${regionId}-file`;
    holder.style.display = "none";
    document.body.appendChild(holder);
    const scanner = new Html5Qrcode(`${regionId}-file`, { verbose: false });
    try {
      try {
        const result = await scanner.scanFileV2(file, false);
        return result.decodedText;
      } catch {
        // Big phone photos sometimes defeat the decoder — feed it a smaller copy.
        const downscaled = await downscaleToBlob(file, 1600);
        const result = await scanner.scanFileV2(downscaled, false);
        return result.decodedText;
      }
    } finally {
      scanner.clear();
      holder.remove();
    }
  }

  async function handlePhoto(file: File | null) {
    setPhotoError(null);
    if (!file) return;
    setPhotoBusy(true);
    try {
      const raw = await decodePhoto(file);
      if (!raw?.trim()) throw new Error("empty");
      capturedRef.current = true;
      onCapturedRef.current(raw.trim(), allowPhotoAttachment && keepPhoto ? file : null);
    } catch {
      setPhotoError("No QR code found in that photo. Get the whole square in frame with good light — or paste the QR text in the Paste tab.");
    } finally {
      setPhotoBusy(false);
    }
  }

  function handlePaste() {
    const text = pasteText.trim();
    if (!text) return;
    capture(text);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine size={18} /> {t("Scan bill QR", "बिलको QR स्क्यान गर्नुहोस्")}
          </DialogTitle>
          <DialogDescription>
            {t("Capture the square QR printed on the vendor's bill — VAT details fill themselves in.", "सप्लायरको बिलमा छापिएको वर्गाकार QR क्याप्चर गर्नुहोस् — भ्याट विवरण आफै भरिन्छ।")}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(next) => {
          capturedRef.current = false;
          if (next === "camera" && secure) setStatus("starting");
          setTab(next);
        }}>
          <TabsList className="w-full">
            <TabsTrigger value="camera" className="flex-1">
              <Camera size={14} className="mr-1.5" /> {t("Camera", "क्यामेरा")}
            </TabsTrigger>
            <TabsTrigger value="photo" className="flex-1">
              <FileImage size={14} className="mr-1.5" /> {t("Photo", "फोटो")}
            </TabsTrigger>
            <TabsTrigger value="paste" className="flex-1">
              {t("Paste", "टाँस्नुहोस्")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="camera" className="mt-3">
            {!secure || status === "error" ? (
              <div className="flex flex-col items-center gap-2 rounded-xl bg-muted p-6 text-center text-muted-foreground">
                <CameraOff className="text-muted-foreground/70" />
                <p className="whitespace-pre-line text-sm leading-relaxed">{error || t("Camera unavailable. Use Photo or Paste.", "क्यामेरा उपलब्ध छैन। फोटो वा टाँस्ने प्रयोग गर्नुहोस्।")}</p>
              </div>
            ) : (
              <>
                <div className="camera-preview relative overflow-hidden rounded-xl bg-camera">
                  {engine === "native" ? (
                    <video ref={setCameraRef} playsInline muted autoPlay className="aspect-[4/3] w-full object-cover" />
                  ) : (
                    <div ref={setCameraRef} id={regionId} className="min-h-[240px] w-full [&_video]:w-full" />
                  )}

                  {status === "starting" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-camera-ink/80">
                      <Loader2 className="animate-spin" />
                      <p className="text-sm">{t("Starting camera…", "क्यामेरा खुल्दै…")}</p>
                    </div>
                  )}

                  {status === "scanning" && (
                    <>
                      <div className="pointer-events-none absolute inset-10 rounded-lg border border-camera-ink/70" />
                      <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-camera/50 py-1.5 text-center text-xs font-semibold text-camera-ink">
                        {t("Hold the QR steady — it captures by itself", "QR स्थिर राख्नुहोस् — यो आफै क्याप्चर हुन्छ")}
                      </p>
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
                    </>
                  )}
                </div>
              </>
            )}
          </TabsContent>

          <TabsContent value="photo" className="mt-3">
            <label
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-surface-muted/50 px-6 py-8 text-center transition-colors hover:border-brand/60",
                photoBusy && "pointer-events-none opacity-60",
              )}
            >
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  void handlePhoto(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              {photoBusy ? <Loader2 className="animate-spin text-brand-ink" /> : <ImagePlus size={24} className="text-brand-ink" />}
              <span className="text-sm font-bold">{photoBusy ? t("Looking for the QR…", "QR खोज्दै…") : t("Choose a photo of the bill", "बिलको फोटो छान्नुहोस्")}</span>
              <span className="text-xs text-muted-foreground">{t("The QR must be square-on and fully visible", "QR सीधा र पूरै देखिने हुनुपर्छ")}</span>
            </label>
            {photoError && (
              <p className="mt-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs leading-relaxed text-destructive">{photoError}</p>
            )}
            {allowPhotoAttachment && <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={keepPhoto}
                onChange={(e) => setKeepPhoto(e.target.checked)}
                className="size-4 accent-brand"
              />
              {t("Keep the photo with the record (compressed, ~100 KB)", "फोटो रेकर्डसँगै राख्नुहोस् (सङ्कुचित, ~१०० KB)")}
            </label>}
          </TabsContent>

          <TabsContent value="paste" className="mt-3 space-y-3">
            <Textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={t('Paste the QR text — JSON like {"seller_pan":"…"} or a verification link.', 'QR पाठ टाँस्नुहोस् — {"seller_pan":"…"} जस्तो JSON वा प्रमाणीकरण लिङ्क।')}
              rows={5}
              className="font-mono text-xs"
              aria-label={t("Paste QR data", "QR डाटा टाँस्नुहोस्")}
            />
            <Button onClick={handlePaste} disabled={!pasteText.trim()} className="w-full">
              {t("Use this data", "यो डाटा प्रयोग गर्नुहोस्")}
            </Button>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

async function downscaleToBlob(file: File, maxEdge: number): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => createImageBitmap(file));
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("downscale failed");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("downscale failed");
  return new File([blob], file.name, { type: "image/jpeg" });
}
