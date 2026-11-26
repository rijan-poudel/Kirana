"use client";

import { useEffect, useRef, useState } from "react";
import type { PriceMode, ProductCardData } from "@/lib/types";
import { isScanSoundOn, setScanSound, subscribeScanSound } from "@/lib/scan-sound";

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
  enabled = true,
  onScanMatch,
  onScanUnknown,
}: {
  products: ProductCardData[];
  enabled?: boolean;
  onScanMatch: (product: ProductCardData) => void;
  onScanUnknown: (barcode: string) => void;
}) {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [scanFlash, setScanFlash] = useState(false);
  const [scanDialogOpen, setScanDialogOpen] = useState(false);
  const [scanCameraActive, setScanCameraActive] = useState(false);

  useEffect(() => {
    function openWithShortcut(event: KeyboardEvent) {
      if (enabled && !scanDialogOpen && event.ctrlKey && event.shiftKey && event.code === "KeyB" && !event.repeat) {
        event.preventDefault();
        try { localStorage.setItem("milan-grocery:scan-card-minimized", "false"); } catch {}
        setScanDialogOpen(true);
        setScanCameraActive(true);
      }
    }
    window.addEventListener("keydown", openWithShortcut);
    return () => window.removeEventListener("keydown", openWithShortcut);
  }, [enabled, scanDialogOpen]);

  // Payment should have one clear focus and a stable bill.
  useEffect(() => {
    if (!enabled) {
      setScanDialogOpen(false);
      setScanCameraActive(false);
    }
  }, [enabled]);

  // Sound preference is owned by lib/scan-sound (localStorage + event), so the
  // profile popup's toggle and this hook stay in sync in the same tab.
  useEffect(() => {
    setSoundEnabled(isScanSoundOn());
    return subscribeScanSound(setSoundEnabled);
  }, []);

  function toggleSound() {
    setScanSound(!soundEnabled);
    setSoundEnabled(!soundEnabled);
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
    if (!enabled) {
      scanBuffer.current = "";
      return;
    }

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (
        e.defaultPrevented ||
        e.isComposing ||
        target?.closest("input, textarea, select, [role='dialog']") ||
        target?.isContentEditable
      ) {
        scanBuffer.current = "";
        return;
      }

      const now = Date.now();
      const diff = now - lastKeyTime.current;
      lastKeyTime.current = now;

      if (e.key === "Enter") {
        const barcode = scanBuffer.current.trim();
        scanBuffer.current = "";

        if (barcode.length >= 3 && diff <= 80) {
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
    // playScanBeep is rebuilt each render but only reads soundEnabled, which is
    // already listed — so this re-subscribes exactly when the beep can change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, onScanMatch, onScanUnknown, soundEnabled, enabled]);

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
