import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });

for (const width of [320, 390, 1366]) {
  test(`sale cards separate setup items and keep touch actions usable at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const add = page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true });
    await expect(add).toBeVisible();
    const target = (await add.boundingBox())!;
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
    const search = page.getByRole("textbox", { name: "Search products by name or barcode", exact: true });
    await search.fill("Candle");
    await expect(page.getByRole("heading", { name: "Needs setup", exact: true })).toBeVisible();
    const setup = page.locator("[data-product-card]").filter({ hasText: "Candle" });
    await expect(setup.getByRole("link", { name: "Set up selling pack", exact: true })).toBeVisible();
    await expect(setup.getByRole("button", { name: /^Add one/ })).toHaveCount(0);
    await search.fill("");
    await expect(page.getByRole("button", { name: "Scan barcode", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`sales-${width}.png`), animations: "disabled" });
  });
}

test("mobile checkout shows the same discounted amount as the bill and payment", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }).click();
  const shortcut = page.locator(".mobile-checkout-shortcut").getByRole("button");
  await expect(shortcut).toBeEnabled();
  await expect(shortcut).toContainText("Rs. 192.00");
  await page.getByRole("button", { name: /^Current Bill/ }).click();
  await page.locator("#pos-discount-toggle").click();
  await page.getByRole("button", { name: "-10%", exact: true }).click();
  await page.getByRole("button", { name: "Products", exact: true }).click();
  await expect(shortcut).toContainText("Rs. 172.80");
  const bounds = (await shortcut.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath("discounted-mobile-checkout.png"), animations: "disabled" });
  await shortcut.click();
  await expect(page.getByText("Total Amount to Pay", { exact: true })).toBeVisible();
  await expect(page.getByText("Total Amount to Pay", { exact: true }).locator("..").locator("..")).toContainText("Rs. 172.80");
});
