/* Milan Grocery service worker — the offline shell.
 *
 * Deliberately tiny and conservative:
 *  - content-hashed static build assets and the app icon: cache-first;
 *  - page navigations: network-first, falling back to self-contained recovery
 *    when the shop PC is unreachable — never serving a stale billing screen;
 *  - /api/* and everything else: untouched, so books data is never cached.
 */
const CACHE_PREFIX = "milan-grocery-";
const CACHE = CACHE_PREFIX + "v6";

// Keep recovery inside the worker: a cached Next page still needs its CSS and
// scripts, which may never have been visited or may belong to an older build.
// This document also works when Cache Storage is full or unavailable.
const OFFLINE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="light">
  <title>Connection lost — Kirana</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center;
      padding: 24px; background: #faf9f5; color: #221f19;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.6; }
    main { width: 100%; max-width: 440px; padding: clamp(24px, 6vw, 40px);
      border: 1px solid #e7e4db; border-radius: 24px; background: #ffffff;
      box-shadow: 0 8px 28px rgb(34 31 25 / 5%); }
    .symbol { display: inline-grid; place-items: center; width: 48px; height: 48px;
      border-radius: 50%; background: #edf2df; color: #2d4c00; }
    h1 { margin: 20px 0 12px; font-size: 24px; line-height: 1.3; letter-spacing: -.025em; }
    p { margin: 12px 0; color: #5d594d; }
    a { display: inline-flex; align-items: center; justify-content: center; min-height: 48px;
      margin-top: 12px; padding: 12px 20px; border-radius: 999px; background: #bddba5;
      color: #294723; font-weight: 600; text-decoration: none; }
    a:hover { background: #adcf94; }
    a:focus-visible { outline: 3px solid #2d4c00; outline-offset: 4px; }
    .hint { margin-top: 24px; font-size: 14px; }
  </style>
</head>
<body>
  <main>
    <span class="symbol" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m2 2 20 20M8.5 16.5a5 5 0 0 1 7 0M12 20h.01M5 12a10 10 0 0 1 5-2.5M16 10a10 10 0 0 1 3 2M2 8a16 16 0 0 1 4-2M10 4.5A16 16 0 0 1 22 8"/></svg></span>
    <h1>Can't Reach Shop PC</h1>
    <p lang="ne">पसलको कम्प्युटरसँग सम्पर्क हुन सकेन। कम्प्युटरमा एप चलिरहेको छ र यो फोन उही वाइफाइमा जोडिएको छ कि छैन जाँच्नुहोस्।</p>
    <p>Check that the app is running on the shop computer and this device is connected to the same Wi-Fi.</p>
    <a href=""><span lang="ne">पुनः प्रयास गर्नुहोस्</span>&nbsp;/ Try Again</a>
    <p class="hint">If a sale was interrupted, reconnect and check its status before starting another bill.</p>
    <p class="hint" lang="ne">बिक्री बीचमै रोकिएको भए, फेरि जोडिएपछि अर्को बिल बनाउनुअघि त्यस बिक्रीको अवस्था जाँच्नुहोस्।</p>
  </main>
</body>
</html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    // The icon is optional; an unavailable server or storage must not prevent
    // installing recovery, whose entire document is already in this worker.
    caches.open(CACHE).then((cache) => cache.addAll(["/icon.svg"])).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key))),
      )
      .catch(() => {}) // Recovery also works without Cache Storage.
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // books data — never cached

  const hashedAsset = url.pathname.startsWith("/_next/static/") && /[.-][a-f\d]{8,}\.[a-z\d]+$/i.test(url.pathname);
  if (hashedAsset || url.pathname === "/icon.svg") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE).catch(() => null);
        const hit = await cache?.match(request).catch(() => undefined);
        if (hit) return hit;

        const response = await fetch(request);
        if (cache && response.ok && !response.redirected) {
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      })(),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => new Response(OFFLINE_HTML, {
        status: 503,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      })),
    );
  }
});
