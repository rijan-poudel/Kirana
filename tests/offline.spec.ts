import { test, expect } from "@playwright/test";

test.describe("Offline & Zero-External-Asset Verification", () => {
  test("bypasses cached scripts without a content hash", async ({ page }) => {
    await page.goto("/");
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    const status = await page.evaluate(async () => {
      const cache = await caches.open("milan-grocery-v3");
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

    await context.setOffline(true);
    await page.goto("/inventory");
    const offlineHeading = page.getByRole("heading", { name: /Can't Reach Shop PC/ });
    await expect(offlineHeading).toBeVisible();

    await context.setOffline(false);
    await page.getByRole("link", { name: /Try Again/ }).click();
    await expect(page).toHaveURL("/");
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
      if (path === "/reports") await expect(page.locator(".recharts-wrapper").first()).toBeVisible();
    }

    // Assert that zero external requests were attempted
    expect(externalRequests).toEqual([]);
  });

  test("applies the configured local font stack", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Check computed font-family on body contains Plus Jakarta Sans or Noto Sans Devanagari
    const fontFamily = await page.evaluate(() => {
      return window.getComputedStyle(document.body).fontFamily;
    });

    expect(fontFamily.toLowerCase()).toContain("plus jakarta");
  });
});
