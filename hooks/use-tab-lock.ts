"use client";

import { useEffect, useState } from "react";

const LOCK_KEY = "milan_pos_active_tab";

export function useTabLock() {
  const [hasMultipleTabs, setHasMultipleTabs] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const myTabId = "tab_" + Math.random().toString(36).slice(2, 9);
    let channel: BroadcastChannel | null = null;

    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel("milan_counter_channel");
        channel.onmessage = (event) => {
          if (event.data?.type === "ping" && event.data.tabId !== myTabId) {
            setHasMultipleTabs(true);
            channel?.postMessage({ type: "pong", tabId: myTabId });
          } else if (event.data?.type === "pong" && event.data.tabId !== myTabId) {
            setHasMultipleTabs(true);
          }
        };

        channel.postMessage({ type: "ping", tabId: myTabId });
      }
    } catch {
      // Fallback or unsupported
    }

    // Heartbeat via localStorage
    const heartbeatTimer = setInterval(() => {
      try {
        const currentLock = localStorage.getItem(LOCK_KEY);
        if (currentLock && currentLock !== myTabId) {
          const parsed = JSON.parse(currentLock);
          if (Date.now() - parsed.timestamp < 3000) {
            setHasMultipleTabs(true);
          }
        }
        localStorage.setItem(
          LOCK_KEY,
          JSON.stringify({ tabId: myTabId, timestamp: Date.now() })
        );
      } catch {}
    }, 2000);

    return () => {
      clearInterval(heartbeatTimer);
      channel?.close();
    };
  }, []);

  return { hasMultipleTabs };
}
