import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "phone-390", width: 390, height: 844 },
];

const PAGES = [
  { name: "pos-counter", path: "/" },
  { name: "inventory", path: "/inventory" },
  { name: "customers-khata", path: "/customers" },
  { name: "suppliers", path: "/suppliers" },
  { name: "reorder", path: "/reorder" },
  { name: "reports", path: "/reports" },
  { name: "delivery", path: "/delivery" },
];

test.describe("Verification Visual QA & Screenshots", () => {
  for (const pageInfo of PAGES) {
    for (const vp of VIEWPORTS) {
      test(`Verify ${pageInfo.name} (${vp.name})`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(pageInfo.path);
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(500);

        // Light mode screenshot
        await page.screenshot({
          path: `redesign-screenshots/verify/${pageInfo.name}-${vp.name}-light.png`,
          fullPage: true,
        });

        // Dark mode screenshot
        const themeToggle = page.getByLabel("Toggle theme").first();
        if (await themeToggle.isVisible()) {
          await themeToggle.click();
          await page.waitForTimeout(300);
          await page.screenshot({
            path: `redesign-screenshots/verify/${pageInfo.name}-${vp.name}-dark.png`,
            fullPage: true,
          });
          // Restore light mode
          await themeToggle.click();
          await page.waitForTimeout(200);
        }
      });
    }
  }

  test("Edge case: long names, large amounts, and heavy cart scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Add items to cart
    const itemTiles = page.getByRole("button", { name: /^Add 1 .+ to bill/ });
    if ((await itemTiles.count()) > 0) {
      // Add items multiple times
      for (let i = 0; i < 5; i++) {
        await itemTiles.first().click();
      }
      await page.waitForTimeout(600);
    }

    // Verify cart container is visible with proceed button
    const checkoutBtn = page.getByRole("button", { name: /Proceed to Payment|बिल भुक्तानी गर्नुहोस्/i });
    await expect(checkoutBtn).toBeVisible();

    // Take screenshot of active cart
    await page.screenshot({
      path: "redesign-screenshots/verify/edge-case-active-cart-desktop.png",
      fullPage: true,
    });
  });
});
