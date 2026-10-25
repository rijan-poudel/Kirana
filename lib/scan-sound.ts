/**
 * Scan-beep preference, shared by the scanner hook and the profile popup's
 * sound toggle. Lives in localStorage + a same-tab custom event so the popup
 * can flip it while the counter's scanner is already mounted (the `storage`
 * event only fires in *other* tabs).
 */
export const SCAN_SOUND_KEY = "milan_scan_sound";
export const SCAN_SOUND_EVENT = "milan:scan-sound";

export function isScanSoundOn(): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(SCAN_SOUND_KEY) !== "false";
}

export function setScanSound(on: boolean): void {
  localStorage.setItem(SCAN_SOUND_KEY, String(on));
  window.dispatchEvent(new CustomEvent(SCAN_SOUND_EVENT, { detail: on }));
}

export function subscribeScanSound(cb: (on: boolean) => void): () => void {
  const handler = (e: Event) => cb((e as CustomEvent<boolean>).detail);
  window.addEventListener(SCAN_SOUND_EVENT, handler);
  return () => window.removeEventListener(SCAN_SOUND_EVENT, handler);
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    sharedAudioCtx ??= new Ctor();
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/** Crisp retail beep for barcode scanner or product fast-add. */
export function playScanBeep(): void {
  if (!isScanSoundOn()) return;
  try {
    navigator.vibrate?.(35);
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1250, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.11);
  } catch {
    // Graceful fallback
  }
}

/** Satisfying major arpeggio chime for successful checkout / bill completion. */
export function playSuccessChime(): void {
  if (!isScanSoundOn()) return;
  try {
    navigator.vibrate?.([40, 60, 80]);
    const ctx = getAudioContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.06);
      gain.gain.setValueAtTime(0, ctx.currentTime + idx * 0.06);
      gain.gain.linearRampToValueAtTime(0.09, ctx.currentTime + idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.06 + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.06);
      osc.stop(ctx.currentTime + idx * 0.06 + 0.36);
    });
  } catch {
    // Graceful fallback
  }
}

/** Low buzz for error, duplicate, credit limit breach, or rejected action. */
export function playErrorBuzz(): void {
  if (!isScanSoundOn()) return;
  try {
    navigator.vibrate?.([100, 50, 100]);
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
  } catch {
    // Graceful fallback
  }
}
