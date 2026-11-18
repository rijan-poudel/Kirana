import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

const source = await fs.readFile(new URL("../public/sw.js", import.meta.url), "utf8");
const origin = "https://shop.test";

function worker({ network = async () => { throw new TypeError("Disconnected"); }, storageFails = false } = {}) {
  const handlers = new Map();
  const entries = new Map();
  const deleted = [];
  let claimed = false;
  const cache = {
    match: async (request) => entries.get(typeof request === "string" ? request : request.url)?.clone(),
    put: async (request, response) => entries.set(typeof request === "string" ? request : request.url, response.clone()),
    addAll: async (paths) => {
      for (const path of paths) await network(new Request(new URL(path, origin)));
    },
  };
  vm.runInNewContext(source, {
    URL, Response,
    fetch: network,
    caches: {
      open: async () => { if (storageFails) throw new Error("Storage unavailable"); return cache; },
      match: async () => { if (storageFails) throw new Error("Storage unavailable"); return undefined; },
      keys: async () => { if (storageFails) throw new Error("Storage unavailable"); return ["milan-grocery-v3", "unrelated-app-cache"]; },
      delete: async (name) => { deleted.push(name); return true; },
    },
    self: {
      location: { origin },
      addEventListener: (name, handler) => handlers.set(name, handler),
      skipWaiting: async () => {},
      clients: { claim: async () => { claimed = true; } },
    },
  });
  return {
    entries, deleted,
    async lifecycle(name) {
      let work;
      handlers.get(name)({ waitUntil: (promise) => { work = promise; } });
      await work;
      if (name === "activate") assert.equal(claimed, true, "Take control even when cache cleanup fails");
    },
    async request(path, { method = "GET", mode = "navigate" } = {}) {
      let response;
      handlers.get("fetch")({
        request: { url: new URL(path, origin).href, method, mode },
        respondWith: (promise) => { response = promise; },
      });
      return response;
    },
  };
}

// Recovery must not require a previously cached Next page, scripts, or fonts.
for (const storageFails of [false, true]) {
  const offline = worker({ storageFails });
  const response = await offline.request("/inventory?search=rice");
  assert.equal(response.status, 503, "An unreachable shop returns an explicit recovery response");
  assert.match(response.headers.get("content-type"), /text\/html.*charset=utf-8/i);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const html = await response.text();
  assert.match(html, /Can't Reach Shop PC/);
  assert.match(html, /<style>/);
  assert.match(html, /href=""/, "Retry reloads the requested route and its search parameters");
  assert.doesNotMatch(html, /<script\b|<link\b|<img\b|@import|url\(/i, "Recovery has no external asset dependencies");
  assert.doesNotMatch(html, /सबै बिलहरू सुरक्षित|Any completed bills are safely saved/, "Do not imply an uncertain sale is confirmed");
}

const online = worker({ network: async () => new Response("live inventory", { status: 200 }) });
const live = await online.request("/inventory");
assert.equal(await live.text(), "live inventory", "Connected navigation always uses the server");
assert.equal(online.entries.size, 0, "Do not cache shop pages or books");
const serverError = worker({ network: async () => new Response("server error", { status: 500 }) });
assert.equal((await serverError.request("/inventory")).status, 500, "Do not disguise server errors as a disconnection");

for (const [path, options] of [
  ["/api/alerts", {}],
  ["/", { method: "POST" }],
  ["/inventory?_rsc=abc", { mode: "cors" }],
  ["https://other.test/page", {}],
]) {
  assert.equal(await online.request(path, options), undefined, "API, mutations, RSC and foreign requests bypass the cache");
}

const assets = worker({ network: async () => new Response("new asset") });
const hashed = "/_next/static/chunks/page-a1b2c3d4.js";
await assets.request(hashed, { mode: "cors" });
assert.equal(assets.entries.size, 1, "Immutable build assets can be cached");
assets.entries.set(new URL(hashed, origin).href, new Response("cached asset"));
assert.equal(await (await assets.request(hashed, { mode: "cors" })).text(), "cached asset");
const unhashed = "/_next/static/qa-unhashed.js";
assert.equal(await assets.request(unhashed, { mode: "cors" }), undefined, "Unhashed dev scripts bypass the cache");

// A broken icon fetch or unavailable storage must not prevent worker installation.
await worker().lifecycle("install");
await worker({ storageFails: true }).lifecycle("install");
await worker({ storageFails: true }).lifecycle("activate");
await online.lifecycle("activate");
assert.deepEqual(online.deleted, ["milan-grocery-v3"], "Remove our obsolete cache, never another application's cache");

console.log("Service worker: self-contained recovery, route retry, cache failures, live data and asset safety passed.");
