import assert from "node:assert";

// Simulation of BroadcastChannel and sessionStorage across tabs
class MockBroadcastChannel {
  name: string;
  onmessage: ((event: { data: any }) => void) | null = null;
  private static channels: Map<string, Set<MockBroadcastChannel>> = new Map();

  constructor(name: string) {
    this.name = name;
    if (!MockBroadcastChannel.channels.has(name)) {
      MockBroadcastChannel.channels.set(name, new Set());
    }
    MockBroadcastChannel.channels.get(name)!.add(this);
  }

  postMessage(data: any) {
    const listeners = MockBroadcastChannel.channels.get(this.name);
    if (!listeners) return;
    for (const listener of listeners) {
      if (listener !== this && listener.onmessage) {
        // BroadcastChannel does not deliver to self
        listener.onmessage({ data: JSON.parse(JSON.stringify(data)) });
      }
    }
  }

  close() {
    MockBroadcastChannel.channels.get(this.name)?.delete(this);
  }

  static reset() {
    MockBroadcastChannel.channels.clear();
  }
}

// Logic extracted from hooks/use-tab-lock.ts
class TabLockSimulator {
  sessionStorage: Record<string, string> = {};
  channel: MockBroadcastChannel | null = null;
  myTabId: string;
  hasMultipleTabs: boolean = false;
  activePeers: Map<string, number> = new Map();
  peerTimeoutMs: number;

  constructor(sessionStorageInit: Record<string, string> = {}, peerTimeoutMs = 100) {
    this.sessionStorage = { ...sessionStorageInit };
    this.peerTimeoutMs = peerTimeoutMs;
    this.myTabId = this.getOrCreateTabId();
  }

  createTabId(): string {
    return "tab_" + Math.random().toString(36).slice(2, 9) + "_" + Date.now();
  }

  getOrCreateTabId(): string {
    let id = this.sessionStorage["milan_counter_tab_id"];
    if (!id) {
      id = this.createTabId();
      this.sessionStorage["milan_counter_tab_id"] = id;
    }
    return id;
  }

  updateState(now = Date.now()) {
    for (const [peerId, lastSeen] of this.activePeers.entries()) {
      if (now - lastSeen > this.peerTimeoutMs) {
        this.activePeers.delete(peerId);
      }
    }
    this.hasMultipleTabs = this.activePeers.size > 0;
  }

  mount() {
    this.channel = new MockBroadcastChannel("milan_counter_channel");
    this.channel.onmessage = (event) => {
      if (!event.data || typeof event.data !== "object") return;
      const { type, tabId } = event.data;

      if (tabId === this.myTabId && (type === "ping" || type === "pong")) {
        this.myTabId = this.createTabId();
        this.sessionStorage["milan_counter_tab_id"] = this.myTabId;
        this.channel?.postMessage({ type: "ping", tabId: this.myTabId });
        return;
      }

      if (!tabId || tabId === this.myTabId) return;

      if (type === "ping") {
        this.activePeers.set(tabId, Date.now());
        this.updateState();
        this.channel?.postMessage({ type: "pong", tabId: this.myTabId });
      } else if (type === "pong") {
        this.activePeers.set(tabId, Date.now());
        this.updateState();
      } else if (type === "close") {
        this.activePeers.delete(tabId);
        this.updateState();
      }
    };

    // Announce
    this.channel.postMessage({ type: "ping", tabId: this.myTabId });
  }

  heartbeat(now = Date.now()) {
    this.channel?.postMessage({ type: "ping", tabId: this.myTabId });
    this.updateState(now);
  }

  unmount() {
    this.channel?.postMessage({ type: "close", tabId: this.myTabId });
    this.channel?.close();
  }
}

async function runTests() {
  console.log("Starting useTabLock simulation tests...");

  // Test 1: Single tab mount
  {
    MockBroadcastChannel.reset();
    const tab1 = new TabLockSimulator();
    tab1.mount();
    assert.strictEqual(tab1.hasMultipleTabs, false, "Single tab must not have multiple tabs");
    tab1.heartbeat();
    assert.strictEqual(tab1.hasMultipleTabs, false, "Single tab after heartbeat must not have multiple tabs");
    tab1.unmount();
    console.log("  ok   single tab does not falsely trigger collision");
  }

  // Test 2: Refresh simulation (same sessionStorage)
  {
    MockBroadcastChannel.reset();
    const session = { milan_counter_tab_id: "tab_fixed_123" };
    const tab1BeforeReload = new TabLockSimulator(session);
    tab1BeforeReload.mount();
    assert.strictEqual(tab1BeforeReload.hasMultipleTabs, false);
    tab1BeforeReload.unmount();

    // Reload with preserved sessionStorage
    const tab1AfterReload = new TabLockSimulator(session);
    tab1AfterReload.mount();
    assert.strictEqual(tab1AfterReload.hasMultipleTabs, false, "Reloading tab must not trigger collision");
    tab1AfterReload.unmount();
    console.log("  ok   page reload preserves tab identity and does not falsely trigger");
  }

  // Test 3: Two concurrent tabs
  {
    MockBroadcastChannel.reset();
    const tab1 = new TabLockSimulator();
    tab1.mount();
    assert.strictEqual(tab1.hasMultipleTabs, false);

    const tab2 = new TabLockSimulator();
    tab2.mount();

    assert.strictEqual(tab1.hasMultipleTabs, true, "Tab 1 must detect Tab 2");
    assert.strictEqual(tab2.hasMultipleTabs, true, "Tab 2 must detect Tab 1");
    console.log("  ok   two concurrent tabs correctly detect each other");

    // Close Tab 2
    tab2.unmount();
    assert.strictEqual(tab1.hasMultipleTabs, false, "Tab 1 must return to false after Tab 2 closes");
    console.log("  ok   closing second tab clears collision notice automatically");

    tab1.unmount();
  }

  // Test 4: Tab crash / timeout without clean unmount
  {
    MockBroadcastChannel.reset();
    const tab1 = new TabLockSimulator({}, 50);
    tab1.mount();

    const tab2 = new TabLockSimulator({}, 50);
    tab2.mount();
    assert.strictEqual(tab1.hasMultipleTabs, true);

    // Tab 2 abruptly crashes (channel close without graceful close message)
    tab2.channel?.close();

    // Tab 1 heartbeats after timeout
    const futureTime = Date.now() + 100;
    tab1.heartbeat(futureTime);
    assert.strictEqual(tab1.hasMultipleTabs, false, "Dead peer must be pruned after timeout");
    console.log("  ok   ungracefully closed/crashed tab prunes automatically on timeout");

    tab1.unmount();
  }

  // Test 5: Duplicated tab ID resolution
  {
    MockBroadcastChannel.reset();
    const sharedSession = { milan_counter_tab_id: "tab_cloned_999" };
    const tab1 = new TabLockSimulator(sharedSession);
    tab1.mount();

    // Cloned tab has same sessionStorage initial value
    const tab2 = new TabLockSimulator(sharedSession);
    tab2.mount();

    assert.notStrictEqual(tab1.myTabId, tab2.myTabId, "Duplicated tab IDs must be re-keyed");
    assert.strictEqual(tab1.hasMultipleTabs, true, "Both tabs must detect collision");
    assert.strictEqual(tab2.hasMultipleTabs, true, "Both tabs must detect collision");
    console.log("  ok   duplicated tab ID automatically resolves conflict");

    tab1.unmount();
    tab2.unmount();
  }

  console.log("All useTabLock simulation tests passed successfully!");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
