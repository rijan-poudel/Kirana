import { expect, test } from "@playwright/test";

test("stock-first receipt and issue work independently of purchase billing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory/overview");
  await expect(page.getByRole("heading", { name: "Stock overview" })).toBeVisible();
  await page.getByRole("link", { name: "Receive stock", exact: true }).click();
  await page.getByLabel("Find or scan a product").fill("9800000000031");
  await page.getByLabel("Find or scan a product").press("Enter");
  await page.getByLabel("Wai Wai Noodles quantity").fill("2");
  await page.getByLabel("Wai Wai Noodles unit").selectOption("Carton");
  await expect(page.getByText("60 pcs", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Save movement" }).click();
  await expect(page.getByText("Stock movement saved.")).toBeVisible();
  await page.getByRole("link", { name: "View history" }).click();
  await expect(page.getByText("Wai Wai Noodles", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("+60 pcs", { exact: false }).first()).toBeVisible();
  await page.goto("/inventory/move?kind=out");
  await page.getByLabel("Find or scan a product").fill("9800000000031");
  await page.getByLabel("Find or scan a product").press("Enter");
  await page.getByLabel("Wai Wai Noodles quantity").fill("3");
  await page.getByLabel("Reason / note").fill("Consumed in shop");
  await page.getByRole("button", { name: "Save movement" }).click();
  await expect(page.getByText("Stock movement saved.")).toBeVisible();
  await page.goto("/bills?record=1");
  await expect(page.getByRole("dialog", {name:"Record a purchase bill"})).toBeVisible();
});

test("the billing counter remains directly available on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory/overview");
  await page.getByRole("link", { name: "Open billing counter" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('button:not([disabled])[title^="Add 1 "]').first()).toBeVisible();
  await page.goto("/billing");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("navigation", { name: "Shop navigation" }).getByRole("link", { name: "Sales", exact: true })).toBeVisible();
});
