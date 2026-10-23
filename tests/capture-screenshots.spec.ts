import { test } from "@playwright/test";
import fs from "node:fs";

test("Capture cart and checkout panel screenshots", async ({ page }) => {
  const dir = "redesign-screenshots/ux-check";
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
  await page.waitForTimeout(600);

  // Find the plus button on the first product card (e.g. Eggs)
  const addBtn = page.locator("button[title*='Add 1']").first();
  await addBtn.click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/counter-with-cart-1366.png` });

  // Click proceed to payment button
  const checkoutBtn = page.locator("button:has-text('Proceed to Payment')");
  await checkoutBtn.click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/counter-payment-open-1366.png` });
});
