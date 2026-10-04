"use client";

import { useEffect } from "react";

/** Registers the offline shell. No-ops in browsers without service workers. */
export default function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Offline shell is best-effort — billing never depends on it.
      });
    }
  }, []);
  return null;
}
