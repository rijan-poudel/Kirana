"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ShopSetup } from "@/components/shop-setup";
import type { KiranaDesktopAPI } from "@/electron/preload";
import type { ShopProfile } from "@/lib/shop-profile";

/** Keep the success screen visible through the server action's revalidation. */
export function ShopSetupGate({ required, profile, children }: { required: boolean; profile: ShopProfile; children: ReactNode }) {
  const [settingUp, setSettingUp] = useState(required);
  const [windowsCaption, setWindowsCaption] = useState(false);
  useEffect(() => {
    setWindowsCaption(Boolean((window as Window & { kiranaDesktop?: KiranaDesktopAPI }).kiranaDesktop?.hasWindowsCaption));
  }, []);
  return settingUp ? (
    <div data-windows-caption={windowsCaption || undefined} className="flex min-h-dvh flex-col">
      <ShopSetup initial={profile} firstRun onComplete={() => setSettingUp(false)} />
    </div>
  ) : children;
}
