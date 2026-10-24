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
