import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "phone-390", width: 390, height: 844 },
];

const PAGES = [
  { name: "khata", path: "/khata" },
  { name: "inventory", path: "/inventory" },
  { name: "count", path: "/count" },
  { name: "reorder", path: "/reorder" },
  { name: "suppliers", path: "/suppliers" },
  { name: "bills", path: "/bills" },
  { name: "delivery", path: "/delivery" },
  { name: "reports", path: "/reports" },
];

test.describe("Phase 3 Restyled Pages Screenshots", () => {
  for (const pageInfo of PAGES) {
    for (const vp of VIEWPORTS) {
      test(`Capture ${pageInfo.name} (${vp.name})`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });

        await page.goto(pageInfo.path);
        await page.waitForLoadState("networkidle");

        // Light mode
        await page.screenshot({
          path: `redesign-screenshots/phase-3/${pageInfo.name}-${vp.name}-light.png`,
          fullPage: true,
        });

        // Dark mode
        const themeToggle = page.getByLabel("Toggle theme").first();
        if (await themeToggle.isVisible()) {
          await themeToggle.click();
          await page.waitForTimeout(300);
          await page.screenshot({
            path: `redesign-screenshots/phase-3/${pageInfo.name}-${vp.name}-dark.png`,
            fullPage: true,
          });
          // Restore light mode for next run
          await themeToggle.click();
          await page.waitForTimeout(200);
        }
      });
    }
  }
});
