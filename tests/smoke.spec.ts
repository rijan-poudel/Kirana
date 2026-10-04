import { expect, test } from "@playwright/test";

/**
 * One full billing round-trip — the daily loop a helper does fifty times a
 * day: tap items on the shelf, checkout with cash, see the receipt, then the
 * owner voids the bill from Reports and the books go back to where they were.
 *
 * The run creates and voids its own bill, so it leaves the shop's data alone.
 */

test("billing round-trip: sell, see the receipt, void from Reports", async ({ page }) => {
  // ── 1. Sell: two different items off the shelf ──
  await page.goto("/");

  const tiles = page.getByRole("button", { name: /^Add 1 .+ to bill/ });
  await expect(tiles.first()).toBeVisible();
  await tiles.first().click();
  await tiles.nth(1).click();

  await page.getByRole("button", { name: /Checkout/ }).first().click();

  // ── 2. Cash checkout — exact amount, default CASH flow ──
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Complete sale/)).toBeVisible();
  await dialog.getByRole("button", { name: /Complete sale/ }).click();

  // The receipt screen answers: sale complete, with a bill number.
  await expect(dialog.getByText(/Sale complete!/)).toBeVisible();
  await expect(dialog.getByText(/Receipt #|Tax Invoice #/)).toBeVisible();

  // Close the receipt — the counter must come back empty and ready.
  await dialog.getByRole("button", { name: /New sale/ }).click();
  await expect(page.getByText(/The bill is empty|बिल खाली छ/).first()).toBeVisible();

  // ── 3. Void it from Reports — the books return to where they were ──
  await page.goto("/reports");
  await page.getByRole("tab", { name: /Transactions/ }).click();
  const row = page.locator("tr", { hasText: /Retail|Wholesale/i }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button").last().click();
  await page.getByRole("menuitem", { name: /Void bill/ }).click();

  await expect(page.getByText(/Void this/)).toBeVisible();
  await page.getByRole("button", { name: /Void bill/ }).last().click();

  await expect(page.getByText(/removed|voided/i).first()).toBeVisible();
});
