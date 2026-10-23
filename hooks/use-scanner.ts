"use client";

import { useEffect, useRef, useState } from "react";
import type { PriceMode, ProductCardData } from "@/lib/types";

let sharedAudioCtx: AudioContext | null = null;
function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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

export function useScanner({
  products,
  onScanMatch,
  onScanUnknown,
}: {
  products: ProductCardData[];
  onScanMatch: (product: ProductCardData) => void;
  onScanUnknown: (barcode: string) => void;
}) {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [scanFlash, setScanFlash] = useState(false);
  const [scanDialogOpen, setScanDialogOpen] = useState(false);
  const [scanCameraActive, setScanCameraActive] = useState(false);

  // Restore sound preference from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("milan_scan_sound");
      if (saved !== null) {
        setSoundEnabled(saved === "true");
      }
    } catch {}
  }, []);

  function toggleSound() {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("milan_scan_sound", String(next));
      } catch {}
      return next;
    });
  }

  function playScanBeep() {
    if (!soundEnabled) return;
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
    } catch {}
  }

  function playModeSwitchSound(m: PriceMode) {
    if (!soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (m === "wholesale") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(420, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(560, ctx.currentTime + 0.09);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.16);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(680, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.09, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.14);
      }
    } catch {}
  }

  function triggerScanFlash() {
    setScanFlash(true);
    setTimeout(() => setScanFlash(false), 300);
  }

  // ── Hardware Barcode Scanner Listener ──
  // Hardware scanners emulate a fast keyboard stream ending in "Enter"
  const scanBuffer = useRef("");
  const lastKeyTime = useRef(0);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // Don't intercept when actively focused in an input/textarea
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        // Allow barcode scanners that focus into input to submit with Enter
        if (e.key === "Enter" && target instanceof HTMLInputElement && target.value.trim()) {
          const val = target.value.trim();
          const match = products.find((p) => p.barcode && p.barcode.trim() === val);
          if (match) {
            e.preventDefault();
            playScanBeep();
            triggerScanFlash();
            onScanMatch(match);
            target.value = "";
            return;
          }
        }
        return;
      }

      const now = Date.now();
      const diff = now - lastKeyTime.current;
      lastKeyTime.current = now;

      if (e.key === "Enter") {
        const barcode = scanBuffer.current.trim();
        scanBuffer.current = "";

        if (barcode.length >= 3) {
          e.preventDefault();
          const match = products.find((p) => p.barcode && p.barcode.trim() === barcode);
          if (match) {
            playScanBeep();
            triggerScanFlash();
            onScanMatch(match);
          } else {
            onScanUnknown(barcode);
          }
        }
        return;
      }

      // If keys arrive in rapid succession (< 50ms), accumulate into barcode buffer
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (diff > 80) {
          scanBuffer.current = e.key;
        } else {
          scanBuffer.current += e.key;
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [products, onScanMatch, onScanUnknown, soundEnabled]);

  return {
    soundEnabled,
    toggleSound,
    scanFlash,
    scanDialogOpen,
    setScanDialogOpen,
    scanCameraActive,
    setScanCameraActive,
    playScanBeep,
    playModeSwitchSound,
    triggerScanFlash,
  };
}
