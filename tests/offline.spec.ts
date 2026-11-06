import { test, expect } from "@playwright/test";

test.describe("Offline & Zero-External-Asset Verification", () => {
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
