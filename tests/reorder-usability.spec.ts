import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test.skip(process.env.KIRANA_E2E_LARGE_CATALOG !== "1", "Requires the isolated large-catalog fixture.");

test("reorder plans batch visible rows while supplier reviews include every matching product", async ({ page }) => {
  await page.goto("/reorder");
  const table = page.getByRole("table", { name: /Reorder products/ });
  await expect(table.getByRole("row")).toHaveCount(61);
  await expect(page.getByRole("status").filter({ hasText: "Showing 60 of 100 products" })).toBeVisible();
  await page.getByRole("button", { name: "Review supplier order", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Review purchase order", exact: true });
  await expect(review.getByRole("listitem")).toHaveCount(100);
  await expect(review.getByRole("combobox", { name: "Choose a supplier", exact: true })).toBeVisible();
  await expect(review.getByRole("spinbutton", { name: "Fixture product 099", exact: true })).toHaveValue("5");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Show more products (40 remaining)", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(101);
  const search = page.getByRole("textbox", { name: "Search products to reorder", exact: true });
  await search.fill("Fixture product 099");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("Fixture product 099");
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(table.getByRole("row")).toHaveCount(61);
});

test("reorder view supports arrow keys and empty searches restore focus on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/reorder");
  const views = page.getByRole("radiogroup", { name: "Reorder view", exact: true });
  await views.getByRole("radio", { name: "By Supplier", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(views.getByRole("radio", { name: "All Items", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("list", { name: "Products to reorder", exact: true }).getByRole("listitem")).toHaveCount(60);
  const search = page.getByRole("textbox", { name: "Search products to reorder", exact: true });
  await search.fill("unmatched reorder search");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
