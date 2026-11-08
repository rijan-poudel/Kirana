/* Milan Grocery service worker — the offline shell.
 *
 * Deliberately tiny and conservative:
 *  - content-hashed static build assets and the app icon: cache-first;
 *  - page navigations: network-first, falling back to a friendly /offline page
 *    when the shop PC is unreachable — never serving a stale billing screen;
 *  - /api/* and everything else: untouched, so books data is never cached.
 */
const CACHE_PREFIX = "milan-grocery-";
const CACHE = CACHE_PREFIX + "v3";
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([OFFLINE_URL, "/icon.svg"])),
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
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL, { cacheName: CACHE })) ?? Response.error()),
    );
  }
});
