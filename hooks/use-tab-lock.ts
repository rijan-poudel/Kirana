"use client";

import { useEffect, useState } from "react";

const CHANNEL_NAME = "milan_counter_channel";
const HEARTBEAT_INTERVAL_MS = 3000;
const PEER_TIMEOUT_MS = 7000;

function createTabId(): string {
  return "tab_" + Math.random().toString(36).slice(2, 9) + "_" + Date.now();
}

function getOrCreateTabId(): string {
  try {
    let tabId = sessionStorage.getItem("milan_counter_tab_id");
    if (!tabId) {
      tabId = createTabId();
      sessionStorage.setItem("milan_counter_tab_id", tabId);
    }
    return tabId;
  } catch {
    return createTabId();
  }
}

export function useTabLock() {
  const [hasMultipleTabs, setHasMultipleTabs] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Purge legacy localStorage keys from prior versions to prevent ghost collisions
    try {
      localStorage.removeItem("milan_pos_active_tabs");
      localStorage.removeItem("milan_pos_active_tab");
    } catch {}

    if (!("BroadcastChannel" in window)) {
      // In the absence of BroadcastChannel support, default to false (no false alarms)
      return;
    }

    let myTabId = getOrCreateTabId();
    let channel: BroadcastChannel | null = null;
    const activePeers = new Map<string, number>();

    function updateState() {
      const now = Date.now();
      for (const [peerId, lastSeen] of activePeers.entries()) {
        if (now - lastSeen > PEER_TIMEOUT_MS) {
          activePeers.delete(peerId);
        }
      }
      setHasMultipleTabs(activePeers.size > 0);
    }

    try {
      channel = new BroadcastChannel(CHANNEL_NAME);

      channel.onmessage = (event: MessageEvent) => {
        if (!event.data || typeof event.data !== "object") return;
        const { type, tabId } = event.data;

        // If another tab has the exact same ID (e.g. duplicated browser tab cloning sessionStorage),
        // regenerate our ID so both tabs coexist without collision.
        if (tabId === myTabId && (type === "ping" || type === "pong")) {
          myTabId = createTabId();
          try {
            sessionStorage.setItem("milan_counter_tab_id", myTabId);
          } catch {}
          channel?.postMessage({ type: "ping", tabId: myTabId });
          return;
        }

        if (!tabId || tabId === myTabId) return;

        if (type === "ping") {
          activePeers.set(tabId, Date.now());
          updateState();
          // Respond so the pinging tab knows we are open
          channel?.postMessage({ type: "pong", tabId: myTabId });
        } else if (type === "pong") {
          activePeers.set(tabId, Date.now());
          updateState();
        } else if (type === "close") {
          activePeers.delete(tabId);
          updateState();
        }
      };

      // Broadcast initial ping to check for existing counter tabs
      channel.postMessage({ type: "ping", tabId: myTabId });
    } catch {
      return;
    }

    // Heartbeat: periodically announce presence and prune stale peers
    const heartbeatTimer = setInterval(() => {
      try {
        channel?.postMessage({ type: "ping", tabId: myTabId });
        updateState();
      } catch {}
    }, HEARTBEAT_INTERVAL_MS);

    function handleUnload() {
      try {
        channel?.postMessage({ type: "close", tabId: myTabId });
      } catch {}
    }

    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);

    return () => {
      clearInterval(heartbeatTimer);
      handleUnload();
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
      try {
        channel?.close();
      } catch {}
    };
  }, []);

  return { hasMultipleTabs };
}
