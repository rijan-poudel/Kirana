import fs from "node:fs/promises";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test.skip(process.env.KIRANA_E2E_OPERATIONS !== "1", "Requires the isolated purchase and delivery fixture.");

test("bills browse in batches while totals and CSV include every matching record", async ({ page }) => {
  await page.goto("/bills");
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(61);
  await page.getByText("Purchase totals & photo storage", { exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Purchase totals & photo storage", exact: true })).toContainText("Rs. 13,560.00");
  await page.getByRole("button", { name: "Close purchase summary", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  const download = await downloading;
  const csv = await fs.readFile((await download.path())!, "utf8");
  expect(csv.trim().split(/\r?\n/)).toHaveLength(121);
  expect(csv).toContain("Fixture vendor 000");
  await page.getByRole("button", { name: "Show more bills (60 remaining)", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(121);
  const search = page.getByRole("textbox", { name: "Search bills", exact: true });
  await search.fill("Fixture vendor 000");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("Fixture vendor 000");
  await search.fill("nonexistent supplier 555");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(table.getByRole("row")).toHaveCount(61);
});

test("delivery search can find history and Upcoming excludes cancelled dispatches", async ({ page }, testInfo) => {
  await page.goto("/delivery");
  const deliveries = page.getByRole("article");
  await expect(deliveries).toHaveCount(60);
  await page.getByRole("button", { name: "Show more deliveries (10 remaining)", exact: true }).click();
  await expect(deliveries).toHaveCount(70);
  const search = page.getByRole("textbox", { name: "Search deliveries", exact: true });
  await search.fill("Historic delivery 079");
  await expect(deliveries).toHaveCount(0);
  await page.getByRole("button", { name: "Search all stages", exact: true }).click();
  await expect(deliveries).toHaveCount(1);
  await expect(deliveries).toContainText("Historic delivery 079");
  await page.getByRole("button", { name: "Clear search", exact: true }).first().click();
  await expect(search).toBeFocused();
  await page.getByRole("combobox", { name: "Filter by delivery stage", exact: true }).selectOption("UPCOMING");
  await expect(page.getByRole("status")).toContainText("Showing 60 of 70 deliveries");
  await expect(deliveries.filter({ hasText: "Historic" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("delivery-phone.png") });
});

test("status updates give immediate feedback and block a second advance", async ({ page }) => {
  await page.goto("/delivery");
  await page.route("**/delivery", async (route) => {
    if (route.request().method() === "POST") await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  const delivery = page.getByRole("article", { name: "Delivery to Active delivery 000", exact: true });
  await delivery.getByRole("button", { name: "Assign Driver", exact: true }).click();
  await expect(delivery.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
  await expect(delivery.getByRole("button", { name: "Return", exact: true })).toBeDisabled();
  await expect(delivery.getByRole("button", { name: "Mark Loaded", exact: true })).toBeVisible();
});

test("delivery item details stay keyboard-scrollable within the phone layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/delivery");
  const delivery = page.getByRole("article", { name: "Delivery to Active delivery 000", exact: true });
  const toggle = delivery.getByRole("button", { name: "Show items (3)", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const items = delivery.getByRole("region", { name: "Items for Active delivery 000", exact: true });
  await expect(items).toBeVisible();
  expect(await items.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await items.focus();
  await items.press("ArrowRight");
  await expect.poll(() => items.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await delivery.getByRole("button", { name: "Hide items (3)", exact: true }).click();
  await expect(items).toBeHidden();
});

test("on-demand dispatch and purchase forms preserve drafts after closing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/delivery");
  await page.getByRole("button", { name: "Create delivery", exact: true }).click();
  const dispatch = page.getByRole("dialog", { name: "Log New Dispatch", exact: true });
  await dispatch.getByLabel("Driver name *", { exact: true }).fill("Draft driver check");
  await expect(dispatch.getByLabel("Driver phone", { exact: true })).toBeHidden();
  await dispatch.getByText("Driver contact & vehicle · Optional", { exact: true }).click();
  await dispatch.getByLabel("Driver phone", { exact: true }).fill("9800000074");
  await dispatch.getByLabel("Vehicle #", { exact: true }).fill("Ba 12 Pa 3456");
  await dispatch.getByRole("button", { name: "Close", exact: true }).first().click();
  await page.getByRole("button", { name: "Create delivery", exact: true }).click();
  await dispatch.getByRole("button", { name: "Continue draft", exact: true }).click();
  await expect(dispatch.getByLabel("Driver name *", { exact: true })).toHaveValue("Draft driver check");
  await expect(dispatch.getByLabel("Driver phone", { exact: true })).toBeVisible();
  await expect(dispatch.getByLabel("Driver phone", { exact: true })).toHaveValue("9800000074");
  await expect(dispatch.getByLabel("Vehicle #", { exact: true })).toHaveValue("Ba 12 Pa 3456");
  await dispatch.getByRole("button", { name: "Close", exact: true }).first().click();
  await page.goto("/bills");
  await page.getByText("Purchase totals & photo storage", { exact: true }).click();
  await page.getByRole("button", { name: "File bill only", exact: true }).click();
  const bill = page.getByRole("dialog", { name: "New bill", exact: true });
  await bill.getByLabel("Vendor (bill from)", { exact: true }).fill("Draft supplier check");
  await bill.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Purchase totals & photo storage", exact: true }).click();
  await page.getByRole("button", { name: "File bill only", exact: true }).click();
  await bill.getByRole("button", { name: "Continue draft", exact: true }).click();
  await expect(bill.getByLabel("Vendor (bill from)", { exact: true })).toHaveValue("Draft supplier check");
});

test("dispatch product search supports keyboard selection and readable phone quantities", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/delivery");
  await page.getByRole("button", { name: "Create delivery", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Log New Dispatch", exact: true });
  const search = dialog.getByRole("combobox", { name: "Search products to add", exact: true });
  await search.fill("Dairy");
  const results = dialog.getByRole("listbox", { name: "Product matches", exact: true });
  await expect(results.getByRole("option")).toHaveCount(2);
  await search.press("ArrowDown");
  await expect(results.getByRole("option", { selected: true })).toContainText("Eggs");
  await search.press("ArrowDown");
  await expect(results.getByRole("option", { selected: true })).toContainText("Milk (Fresh)");
  await search.press("ArrowUp");
  await expect(results.getByRole("option", { selected: true })).toContainText("Eggs");
  await search.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  await expect(results).toBeVisible();
  await search.press("Enter");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  const quantity = dialog.getByRole("spinbutton", { name: "Quantity of Eggs", exact: true });
  await quantity.fill("0");
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await expect(dialog).toContainText("Enter a quantity greater than zero.");
  await quantity.fill("2");
  await expect(quantity).toHaveAttribute("aria-invalid", "false");
  const preview = dialog.getByRole("complementary", { name: "Dispatch preview", exact: true });
  await expect(preview).toContainText("Rs. 384.00");
  await preview.scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("button", { name: "Log Dispatch", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("heading", { name: "Log New Dispatch", exact: true })).toBeInViewport();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Remove line 1", exact: true }).click();
  await expect(search).toBeFocused();
});

test("dispatch validation focuses the first missing field without losing the draft", async ({ page }) => {
  await page.goto("/delivery");
  await page.getByRole("button", { name: "Create delivery", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Log New Dispatch", exact: true });
  await dialog.getByRole("button", { name: "Log Dispatch", exact: true }).click();
  const driver = dialog.getByLabel("Driver name *", { exact: true });
  await expect(driver).toBeFocused();
  await expect(driver).toHaveAccessibleDescription("Driver name is required.");
  await driver.fill("Dispatch keyboard driver");
  await dialog.getByRole("button", { name: "Log & Add Another", exact: true }).click();
  await expect(dialog.locator("#d-destination")).toBeFocused();
  await expect(dialog.locator("#d-destination")).toHaveAccessibleDescription("Select a customer or type a destination name.");
  await expect(driver).toHaveValue("Dispatch keyboard driver");
});
