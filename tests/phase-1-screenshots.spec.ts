import { test, expect } from "@playwright/test";
import { setTheme } from "./helpers/theme";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "phone-390", width: 390, height: 844 },
];

test.describe("Phase 1 Screenshots", () => {
  for (const vp of VIEWPORTS) {
    // The temporary /design-preview route was deleted after Phase 5;
    // only the Counter captures remain relevant for regression tracking.
    test(`Capture Counter page (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // Light mode
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(/Live Counter|लाइभ काउन्टर/i).first()).toBeVisible();
      await page.screenshot({
        path: `redesign-screenshots/phase-1/counter-${vp.name}-light.png`,
        fullPage: true,
      });

      // Dark mode
      await setTheme(page, "dark");
      await page.screenshot({
        path: `redesign-screenshots/phase-1/counter-${vp.name}-dark.png`,
        fullPage: true,
      });
    });
  }
});
