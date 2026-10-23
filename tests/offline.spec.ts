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

    // 1. Visit Counter (POS)
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toBeVisible();
    await expect(page.getByRole("button", { name: /Proceed to Payment|बिल भुक्तानी गर्नुहोस्/i })).toBeVisible();

    // 2. Visit Inventory
    await page.goto("/inventory");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toBeVisible();

    // 3. Visit Customers
    await page.goto("/customers");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toBeVisible();

    // 4. Visit Suppliers
    await page.goto("/suppliers");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toBeVisible();

    // 5. Visit Reports
    await page.goto("/reports");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toBeVisible();

    // 6. Visit Reorder
    await page.goto("/reorder");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toBeVisible();

    // Assert that zero external requests were attempted
    expect(externalRequests).toEqual([]);
  });

  test("verifies self-hosted font styling is loaded and applied", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Check computed font-family on body contains Plus Jakarta Sans or Noto Sans Devanagari
    const fontFamily = await page.evaluate(() => {
      return window.getComputedStyle(document.body).fontFamily;
    });

    expect(fontFamily.toLowerCase()).toContain("plus jakarta");
  });
});
