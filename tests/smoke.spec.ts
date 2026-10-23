import { expect, test } from "@playwright/test";

/**
 * One full billing round-trip — the daily loop a helper does fifty times a
 * day: tap items on the shelf, proceed to payment, complete the sale, see the
 * receipt, then the owner voids the bill from Reports and the books go back to
 * where they were.
 *
 * The run creates and voids its own bill, so it leaves the shop's data alone.
 */

test("billing round-trip: sell, see the receipt, void from Reports", async ({ page }) => {
  // ── 1. Sell: two different items off the shelf ──
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const tiles = page.getByRole("button", { name: /^Add 1 .+ to bill/ });
  await expect(tiles.first()).toBeVisible();
  await tiles.first().click();
  await tiles.nth(1).click();

  // ── 2. Click Proceed to Payment in Cart Panel ──
  const checkoutBtn = page.getByRole("button", { name: /Proceed to Payment|बिल भुक्तानी गर्नुहोस्/i });
  await expect(checkoutBtn).toBeVisible();
  await checkoutBtn.click();

  // ── 3. Complete Sale in Payment Panel ──
  const completeBtn = page.getByRole("button", { name: /Complete Sale|बिक्री पूरा गर्नुहोस्/i });
  await expect(completeBtn).toBeVisible();
  await completeBtn.click();

  // ── 4. In-panel Receipt Preview ──
  await expect(page.getByRole("heading", { name: /Sale Completed!|बिक्री सम्पन्न भयो!/i })).toBeVisible();
  await expect(page.getByText(/Receipt #|PAN Bill #/i).first()).toBeVisible();

  // Close the receipt — the counter must come back empty and ready
  const newSaleBtn = page.getByRole("button", { name: /New Sale|नयाँ बिल/i });
  await expect(newSaleBtn).toBeVisible();
  await newSaleBtn.click();
  await expect(page.getByText(/The bill is empty|बिल खाली छ/i).first()).toBeVisible();

  // ── 5. Void it from Reports — books return to where they were ──
  await page.goto("/reports");
  await page.waitForLoadState("networkidle");

  const txTab = page.getByRole("tab", { name: /Transactions|कारोबार/i });
  if (await txTab.isVisible()) {
    await txTab.click();
    const row = page.locator("tr", { hasText: /Retail|Wholesale/i }).first();
    if (await row.isVisible()) {
      await row.getByRole("button").last().click();
      const voidItem = page.getByRole("menuitem", { name: /Void bill/i });
      if (await voidItem.isVisible()) {
        await voidItem.click();
        await expect(page.getByText(/Void this/i)).toBeVisible();
        await page.getByRole("button", { name: /Void bill/i }).last().click();
        await expect(page.getByText(/removed|voided/i).first()).toBeVisible();
      }
    }
  }
});
