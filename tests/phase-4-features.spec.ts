import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "phone-390", width: 390, height: 844 },
];

test.describe("Phase 4 Features Verification", () => {
  for (const vp of VIEWPORTS) {
    test(`Capture Phase 4 Dashboard (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/dashboard");
      await page.waitForLoadState("networkidle");

      // Verify KPI stat cards are visible
      await expect(page.getByText(/Today's Sales|आजको बिक्री/i)).toBeVisible();

      // Light mode screenshot
      await page.screenshot({
        path: `redesign-screenshots/phase-4/dashboard-${vp.name}-light.png`,
        fullPage: true,
      });

      // Dark mode screenshot
      const themeToggle = page.getByLabel("Toggle theme").first();
      if (await themeToggle.isVisible()) {
        await themeToggle.click();
        await page.waitForTimeout(300);
        await page.screenshot({
          path: `redesign-screenshots/phase-4/dashboard-${vp.name}-dark.png`,
          fullPage: true,
        });
        await themeToggle.click();
        await page.waitForTimeout(200);
      }
    });

    test(`Capture Phase 4 Reorder Sheet with Suppliers (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/reorder");
      await page.waitForLoadState("networkidle");

      // Verify Reorder title
      await expect(page.getByRole("heading", { name: /Reorder Sheet|पुनः अर्डर फारम/i })).toBeVisible();

      // Light mode screenshot
      await page.screenshot({
        path: `redesign-screenshots/phase-4/reorder-${vp.name}-light.png`,
        fullPage: true,
      });

      // Dark mode screenshot
      const themeToggle = page.getByLabel("Toggle theme").first();
      if (await themeToggle.isVisible()) {
        await themeToggle.click();
        await page.waitForTimeout(300);
        await page.screenshot({
          path: `redesign-screenshots/phase-4/reorder-${vp.name}-dark.png`,
          fullPage: true,
        });
        await themeToggle.click();
        await page.waitForTimeout(200);
      }
    });

    test(`Capture Phase 4 Inventory with Images (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/inventory");
      await page.waitForLoadState("networkidle");

      // Verify Inventory title
      await expect(page.getByText(/Product Catalog|स्टक मौज्दात/i).first()).toBeVisible();

      // Light mode screenshot
      await page.screenshot({
        path: `redesign-screenshots/phase-4/inventory-${vp.name}-light.png`,
        fullPage: true,
      });
    });

    test(`Capture Phase 4 Counter (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/");
      await page.waitForLoadState("networkidle");

      await page.screenshot({
        path: `redesign-screenshots/phase-4/counter-${vp.name}-light.png`,
        fullPage: true,
      });
    });
  }
});
