import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "phone-390", width: 390, height: 844 },
];

test.describe("Phase 1 Screenshots", () => {
  for (const vp of VIEWPORTS) {
    test(`Capture design preview (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // Light mode
      await page.goto("/design-preview");
      await page.waitForLoadState("networkidle");
      await expect(page.getByText("Design System & Component Preview")).toBeVisible();
      await page.screenshot({
        path: `redesign-screenshots/phase-1/design-preview-${vp.name}-light.png`,
        fullPage: true,
      });

      // Dark mode toggle via the theme toggle button
      const toggle = page.getByLabel("Toggle theme").first();
      await toggle.click();
      await page.waitForTimeout(400);

      await page.screenshot({
        path: `redesign-screenshots/phase-1/design-preview-${vp.name}-dark.png`,
        fullPage: true,
      });
    });

    test(`Capture Counter page (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // Light mode
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await page.screenshot({
        path: `redesign-screenshots/phase-1/counter-${vp.name}-light.png`,
        fullPage: true,
      });

      // Dark mode
      const toggle = page.getByLabel("Toggle theme").first();
      await toggle.click();
      await page.waitForTimeout(400);

      await page.screenshot({
        path: `redesign-screenshots/phase-1/counter-${vp.name}-dark.png`,
        fullPage: true,
      });
    });
  }
});
