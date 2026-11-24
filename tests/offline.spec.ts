import { test, expect } from "@playwright/test";

test.describe("Offline & Zero-External-Asset Verification", () => {
  test("bypasses cached scripts without a content hash", async ({ page }) => {
    await page.goto("/");
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    const status = await page.evaluate(async () => {
      const cacheName = (await caches.keys()).find((name) => name.startsWith("milan-grocery-"));
      if (!cacheName) throw new Error("The service worker cache was not initialized");
      const cache = await caches.open(cacheName);
      const script = "/_next/static/qa-unhashed.js";
      await cache.put(script, new Response("old script", { status: 200 }));
      try {
        return (await fetch(script)).status;
      } finally {
        await cache.delete(script);
      }
    });

    expect(status).toBe(404);
  });

  test("shows a recovery page when the shop PC is unreachable and retries when it reconnects", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    // The recovery document must work even if no app assets remain in storage.
    await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("milan-grocery-")) await caches.delete(name);
      }
    });
    await context.setOffline(true);
    const response = await page.goto("/inventory?search=rice");
    expect(response?.status()).toBe(503);
    const offlineHeading = page.getByRole("heading", { name: /Can't Reach Shop PC/ });
    await expect(offlineHeading).toBeVisible();
    await expect(page.locator("script, link[rel=stylesheet]")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Try Again/ })).toHaveCSS("background-color", "rgb(189, 219, 165)");

    await context.setOffline(false);
    await page.getByRole("link", { name: /Try Again/ }).click();
    await expect(page).toHaveURL("/inventory?search=rice");
    await expect(offlineHeading).toHaveCount(0);
  });

  test("loads all screens completely offline without any external network access", async ({ page }) => {
    const externalRequests: string[] = [];

    // Intercept all requests and abort any non-localhost/non-127.0.0.1 requests
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
        externalRequests.push(url.href);
        return route.abort("internetdisconnected");
      }
      return route.continue();
    });

    for (const path of ["/", "/inventory", "/khata", "/suppliers", "/reports", "/reorder"]) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("main")).toBeVisible();
      if (path === "/reports") await expect(page.getByRole("heading", { name: "Sales trend", exact: true })).toBeVisible();
    }

    // Assert that zero external requests were attempted
    expect(externalRequests).toEqual([]);
  });

  test("applies the configured local font stack", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // next/font/local exposes a hashed family name; confirm the bundled
    // variable is wired into the real root style rather than a missing name.
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      const root = getComputedStyle(document.documentElement);
      const body = getComputedStyle(document.body).fontFamily;
      return {
        variable: root.getPropertyValue("--font-plus-jakarta").trim(),
        devanagari: root.getPropertyValue("--font-noto-devanagari").trim(),
        body,
      };
    });

    expect(fonts.variable).toBeTruthy();
    expect(fonts.devanagari).toBeTruthy();
    // next/font/local assigns hashed family names from the bundled files.
    expect(fonts.body.toLowerCase()).toMatch(/jakarta/);
    expect(fonts.body.toLowerCase()).toMatch(/devanagari/);
  });
});
