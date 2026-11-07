"use client";

import { useEffect, useState } from "react";
import type { KiranaDesktopAPI } from "@/electron/preload";
import type { UpdateStatus } from "@/electron/update-types";
import { CART_STORAGE_KEY } from "@/lib/constants";
import { readPendingCheckout } from "@/lib/pending-checkout";

export function desktopAPI() {
  return (window as Window & { kiranaDesktop?: KiranaDesktopAPI }).kiranaDesktop;
}

export function useDesktopUpdate(watchConnectivity = false) {
  const [status, setStatus] = useState<UpdateStatus>();
  const [error, setError] = useState("");

  useEffect(() => {
    const desktop = desktopAPI();
    if (!desktop?.getUpdateStatus) {
      setStatus({ installed: "", phase: "unsupported" });
      return;
    }
    let alive = true;
    let received = false;
    const unsubscribe = desktop.onUpdateStatus((next) => {
      received = true;
      setStatus(next);
    });
    void desktop.getUpdateStatus().then((next) => {
      if (alive && !received) setStatus(next);
    }).catch(() => {
      if (alive && !received) setStatus({ installed: "", phase: "error", message: "Couldn’t read the update status. Try again." });
    });
    const online = () => { void desktop.notifyUpdateOnline().catch(() => {}); };
    if (watchConnectivity) window.addEventListener("online", online);
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener("online", online);
    };
  }, [watchConnectivity]);

  async function check() {
    setError("");
    try {
      await desktopAPI()?.checkForUpdate();
    } catch {
      setError("Couldn’t check for updates. Try again.");
    }
  }

  async function restart(version: string) {
    setError("");
    if (readPendingCheckout()) {
      setError("Finish the pending checkout at the counter before restarting.");
      return;
    }
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      const cart = raw ? JSON.parse(raw) : null;
      if (Array.isArray(cart) && cart.length > 0) {
        setError("Finish or hold the current bill at the counter before restarting.");
        return;
      }
      const result = await desktopAPI()?.installUpdate(version);
      if (!result?.ok) setError(result?.error || "Couldn’t restart for the update.");
    } catch {
      setError("Couldn’t restart for the update. Try again.");
    }
  }

  return { status, error, setError, check, restart };
}

export function desktopUpdateMessage(status?: UpdateStatus) {
  if (!status) return "Reading update status…";
  switch (status.phase) {
    case "unsupported": return "Automatic updates are available in the installed Apple Silicon Mac and Windows x64 apps.";
    case "checking": return "Checking for updates…";
    case "downloading": return `Downloading and verifying Kirana ${status.version}…`;
    case "ready": return `Kirana ${status.version} is ready. Restart when you’ve finished the current bill.`;
    case "installing": return "Backing up your shop and installing the update…";
    case "idle": return "You’re up to date.";
    default: return status.message || "Couldn’t check for updates. Kirana will retry.";
  }
}
