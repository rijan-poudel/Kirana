import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "phone-390", width: 390, height: 844 },
];

test.describe("Phase 2 Counter Screenshots", () => {
  for (const vp of VIEWPORTS) {
    test(`Capture Counter 2-pane & inline payment (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/");
      await page.waitForLoadState("networkidle");

      // Add 2 items to the bill
      const addBtns = page.getByRole("button", { name: /^Add 1 /i });
      if (await addBtns.first().isVisible()) {
        await addBtns.first().click();
        await page.waitForTimeout(150);
        await addBtns.nth(1).click();
        await page.waitForTimeout(150);
      }

      // Light mode: Live Bill & Shelf
      await page.screenshot({
        path: `redesign-screenshots/phase-2/counter-${vp.name}-light.png`,
        fullPage: true,
      });

      // Dark mode: Live Bill & Shelf
      const themeToggle = page.getByLabel("Toggle theme").first();
      await themeToggle.click();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: `redesign-screenshots/phase-2/counter-${vp.name}-dark.png`,
        fullPage: true,
      });

      // Switch back to light for payment panel
      await themeToggle.click();
      await page.waitForTimeout(200);

      // Open Inline Checkout
      if (vp.name === "phone-390") {
        const mobileCheckoutBtn = page.getByRole("button", { name: /View Bill & Checkout|Proceed to Payment/i }).first();
        if (await mobileCheckoutBtn.isVisible()) {
          await mobileCheckoutBtn.click();
        }
      } else {
        const checkoutBtn = page.getByRole("button", { name: /Proceed to Payment/i }).first();
        if (await checkoutBtn.isVisible()) {
          await checkoutBtn.click();
        }
      }
      await page.waitForTimeout(300);

      // Light mode: Inline Payment Panel
      await page.screenshot({
        path: `redesign-screenshots/phase-2/payment-panel-${vp.name}-light.png`,
        fullPage: true,
      });

      // Dark mode: Inline Payment Panel
      await themeToggle.click();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: `redesign-screenshots/phase-2/payment-panel-${vp.name}-dark.png`,
        fullPage: true,
      });
    });
  }
});
