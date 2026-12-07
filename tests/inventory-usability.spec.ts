import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("phone stock cards show selling prices and recover from an empty search", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory");
  const stock = page.getByRole("list", { name: "Product stock", exact: true });
  const eggs = stock.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Eggs", exact: true }) });
  await expect(eggs).toContainText("Selling price");
  await expect(eggs).toContainText("Rs. 192.00");
  await expect(eggs).toContainText("/ Dozen");
  const search = page.getByRole("searchbox", { name: "Search stock", exact: true });
  await search.fill("nonexistent item 456789");
  await expect(page.getByText("No matching products", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters", exact: true }).last().click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(eggs).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("stock-phone.png") });
});

test("screen shortcuts stay inside an open delivery form", async ({ page }) => {
  await page.goto("/bills?record=1");
  const dialog = page.getByRole("dialog", { name: "Record a purchase bill", exact: true });
  const close = dialog.getByRole("button", { name: "Close", exact: true }).last();
  await close.focus();
  await close.press("2");
  // Navigation digits are intentionally delayed to distinguish scanner streams.
  await page.waitForTimeout(250);
  await expect(page).toHaveURL(/\/bills\?record=1$/);
  await expect(dialog).toBeVisible();
});

test("large catalogs render in batches while search reaches the whole catalog", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_LARGE_CATALOG !== "1", "Requires the isolated large-catalog fixture.");
  await page.goto("/inventory");
  const table = page.getByRole("table", { name: "Kirana Product Catalog and Stock" });
  await expect(table.getByRole("row")).toHaveCount(61);
  await expect(page.getByRole("status").filter({ hasText: "Showing 60 of 120 products" })).toBeVisible();
  await page.getByRole("button", { name: "Show more products (60 remaining)", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(121);
  const search = page.getByRole("searchbox", { name: "Search stock", exact: true });
  await search.fill("Fixture product 099");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("Fixture product 099");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(61);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("list", { name: "Product stock", exact: true }).getByRole("listitem")).toHaveCount(60);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("scanner-like key streams do not navigate, while an isolated shortcut still works", async ({ page }) => {
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Add product", exact: true }).focus();
  await page.keyboard.type("2xyz", { delay: 10 });
  await page.waitForTimeout(250);
  await expect(page).toHaveURL(/\/inventory$/);
  await page.keyboard.press("2");
  await expect(page).toHaveURL(/\/khata$/);
});


test("count sheets batch large catalogs and keep hidden counts in review and drafts", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_LARGE_CATALOG !== "1", "Requires the isolated large-catalog fixture.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/count");
  const sheet = page.getByRole("list", { name: "Stock count sheet", exact: true });
  const search = page.getByRole("textbox", { name: "Find a product to count" });
  await expect(sheet.getByRole("listitem")).toHaveCount(60);
  await page.getByRole("button", { name: "Show more products (60 remaining)", exact: true }).click();
  await expect(sheet.getByRole("listitem")).toHaveCount(120);
  await search.fill("Fixture product 099");
  const quantity = page.getByRole("textbox", { name: "Counted quantity for Fixture product 099", exact: true });
  await quantity.fill("7");
  await search.fill("not-a-real-product");
  await page.getByRole("button", { name: "Show all products", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(sheet.getByRole("listitem")).toHaveCount(60);
  await page.getByRole("button", { name: "Review count", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Review stock count", exact: true });
  await expect(review).toContainText("1 counted · 1 to update · 119 left untouched");
  await expect(review).toContainText("Fixture product 099");
  await review.getByRole("button", { name: "Keep counting", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Continue count", exact: true }).click();
  await search.fill("Fixture product 099");
  await expect(quantity).toHaveValue("7");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Enter reveals the next count batch instead of wrapping to the first row", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_LARGE_CATALOG !== "1", "Requires the isolated large-catalog fixture.");
  await page.goto("/count");
  const sheet = page.getByRole("list", { name: "Stock count sheet", exact: true });
  const last = sheet.getByRole("textbox").nth(59);
  const previousLabel = await last.getAttribute("aria-label");
  await last.fill("7");
  await last.press("Enter");
  await expect(sheet.getByRole("listitem")).toHaveCount(120);
  await expect(sheet.getByRole("textbox").nth(60)).toBeFocused();
  await expect(page.getByRole("textbox", { name: previousLabel!, exact: true })).toHaveValue("7");
});

test("invalid counts hidden by search are revealed before review, including an entirely invalid sheet", async ({ page }) => {
  await page.goto("/count");
  const search = page.getByRole("textbox", { name: "Find a product to count" });
  const quantity = page.getByRole("textbox", { name: "Counted quantity for Salt (1kg Packet)", exact: true });
  await search.fill("Salt (1kg Packet)");
  await quantity.fill("-1");
  await search.fill("Eggs");
  await page.getByRole("button", { name: "Review count", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("dialog", { name: "Review stock count", exact: true })).toBeHidden();
});

test("count scanner and save shortcuts stay out of the profile dialog", async ({ page }) => {
  await page.goto("/count");
  const search = page.getByRole("textbox", { name: "Find a product to count" });
  await search.fill("9800000000017");
  await search.press("Enter");
  await expect(page.getByRole("textbox", { name: "Counted quantity for Salt (1kg Packet)", exact: true })).toHaveValue("24");
  await page.getByRole("button", { name: /Profile and quick settings/i }).click();
  const profile = page.getByRole("dialog");
  const sound = profile.getByRole("button", { name: /Toggle scan sound/i });
  await sound.focus();
  await page.keyboard.type("9800000000017", { delay: 10 });
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+s");
  await expect(page.getByRole("dialog", { name: "Review stock count", exact: true })).toBeHidden();
  await page.keyboard.press("Escape");
  await search.fill("Salt (1kg Packet)");
  await expect(page.getByRole("textbox", { name: "Counted quantity for Salt (1kg Packet)", exact: true })).toHaveValue("24");
});

test("a recovered pending count is locked until its original save is confirmed", async ({ page }) => {
  await page.goto("/count");
  const quantity = page.getByRole("textbox", { name: "Counted quantity for Salt (1kg Packet)", exact: true });
  await quantity.fill("1");
  await page.evaluate(() => {
    const key = "kirana:draft:stock-count";
    const draft = JSON.parse(localStorage.getItem(key)!);
    const id = Object.keys(draft.entries)[0];
    draft.pending = {
      id: "d".repeat(32),
      lines: [{ productId: id, counted: draft.expected[id], expected: draft.expected[id] }],
      note: "Browser recovery check",
    };
    localStorage.setItem(key, JSON.stringify(draft));
  });
  await page.reload();
  await page.getByRole("button", { name: "Continue count", exact: true }).click();
  await expect(quantity).toBeDisabled();
  await expect(page.getByRole("button", { name: "Review count", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Retry count save", exact: true }).click();
  await expect(page.getByText("Every count matched what was already recorded — nothing to change.")).toBeVisible();
  await expect(quantity).toBeEnabled();
  await expect(quantity).toHaveValue("");
});

test("stock history date filters are preserved in ledger exports", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory/history");
  await page.getByLabel("From (AD)", { exact: true }).fill("2026-12-01");
  await page.getByLabel("To (AD)", { exact: true }).fill("2026-12-07");
  await page.getByLabel("Movement type", { exact: true }).selectOption("STOCK_IN");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/from=2026-12-01/);
  const link = page.getByRole("link", { name: "Export CSV", exact: true });
  await expect(link).toHaveAttribute("href", /kind=stock-history.*reason=STOCK_IN.*from=2026-12-01.*to=2026-12-07/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
