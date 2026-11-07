"use client";

import { useEffect, useState } from "react";

type CameraSupport = { secure: boolean; engine: "native" | "html5" | null };

export function useCameraSupport() {
  const [support, setSupport] = useState<CameraSupport>({ secure: false, engine: null });

  useEffect(() => {
    setSupport({
      secure: window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function",
      engine: "BarcodeDetector" in window ? "native" : "html5",
    });
  }, []);

  return support;
}
