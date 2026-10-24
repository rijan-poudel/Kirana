import { test, expect } from "@playwright/test";
import { setTheme } from "./helpers/theme";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "phone-390", width: 390, height: 844 },
];

test.describe("Phase 4 Features Verification", () => {
  for (const vp of VIEWPORTS) {
    // The standalone Dashboard was folded into Reports (Overview tab) — the
    // owner works the counter all day and reads analytics after close.
    test(`Capture Reports analytics on Overview (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/reports");
      await page.waitForLoadState("networkidle");

      // Verify the Last 7 Days analytics section renders
      await expect(page.getByText(/Last 7 Days|पछिल्ला ७ दिन/i).first()).toBeVisible();

      // Light mode screenshot
      await page.screenshot({
        path: `redesign-screenshots/phase-4/analytics-${vp.name}-light.png`,
        fullPage: true,
      });

      // Dark mode screenshot
      await setTheme(page, "dark");
      await page.screenshot({
        path: `redesign-screenshots/phase-4/analytics-${vp.name}-dark.png`,
        fullPage: true,
      });
      await setTheme(page, "light");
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
      await setTheme(page, "dark");
      await page.screenshot({
        path: `redesign-screenshots/phase-4/reorder-${vp.name}-dark.png`,
        fullPage: true,
      });
      await setTheme(page, "light");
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
