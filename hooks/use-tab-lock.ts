"use client";

import { useEffect, useState } from "react";

const ACTIVE_TABS_KEY = "milan_pos_active_tabs";
const HEARTBEAT_INTERVAL_MS = 2000;
const TAB_TIMEOUT_MS = 4500;

export function useTabLock() {
  const [hasMultipleTabs, setHasMultipleTabs] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const myTabId = "tab_" + Math.random().toString(36).slice(2, 9);
    let channel: BroadcastChannel | null = null;

    function checkActiveTabs() {
      try {
        const raw = localStorage.getItem(ACTIVE_TABS_KEY);
        const now = Date.now();
        const tabs: Record<string, number> = raw ? JSON.parse(raw) : {};

        // Prune expired tabs (> 4.5s without heartbeat)
        const activeOtherTabs = Object.entries(tabs).filter(
          ([id, timestamp]) => id !== myTabId && now - timestamp < TAB_TIMEOUT_MS
        );

        setHasMultipleTabs(activeOtherTabs.length > 0);

        // Keep registry clean
        const cleanTabs: Record<string, number> = {};
        for (const [id, timestamp] of Object.entries(tabs)) {
          if (now - timestamp < TAB_TIMEOUT_MS) {
            cleanTabs[id] = timestamp;
          }
        }
        cleanTabs[myTabId] = now;
        localStorage.setItem(ACTIVE_TABS_KEY, JSON.stringify(cleanTabs));
      } catch {
        // Fallback gracefully
      }
    }

    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel("milan_counter_channel");
        channel.onmessage = (event) => {
          if (event.data?.type === "ping" && event.data.tabId !== myTabId) {
            setHasMultipleTabs(true);
            channel?.postMessage({ type: "pong", tabId: myTabId });
          } else if (event.data?.type === "pong" && event.data.tabId !== myTabId) {
            setHasMultipleTabs(true);
          } else if (event.data?.type === "close" && event.data.tabId !== myTabId) {
            checkActiveTabs();
          }
        };

        channel.postMessage({ type: "ping", tabId: myTabId });
      }
    } catch {
      // BroadcastChannel unavailable
    }

    // Initial check & register self
    checkActiveTabs();

    // Heartbeat timer
    const heartbeatTimer = setInterval(checkActiveTabs, HEARTBEAT_INTERVAL_MS);

    function removeSelf() {
      try {
        channel?.postMessage({ type: "close", tabId: myTabId });
        const raw = localStorage.getItem(ACTIVE_TABS_KEY);
        if (raw) {
          const tabs: Record<string, number> = JSON.parse(raw);
          delete tabs[myTabId];
          localStorage.setItem(ACTIVE_TABS_KEY, JSON.stringify(tabs));
        }
      } catch {}
    }

    window.addEventListener("beforeunload", removeSelf);

    return () => {
      clearInterval(heartbeatTimer);
      removeSelf();
      window.removeEventListener("beforeunload", removeSelf);
      channel?.close();
    };
  }, []);

  return { hasMultipleTabs };
}
