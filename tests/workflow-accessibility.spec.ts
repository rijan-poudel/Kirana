import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const routes = [
  "/", "/inventory", "/inventory/history", "/count", "/reorder", "/reorder/orders",
  "/khata", "/suppliers", "/bills", "/delivery", "/reports", "/closing", "/settings", "/scan", "/offline",
];

test("shop screens fit phone and laptop widths without client errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${new URL(page.url()).pathname} — ${error.message}`));

  for (const route of routes) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
    for (const width of [390, 1366]) {
      await page.setViewportSize({ width, height: 768 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `${route} overflows at ${width}px`).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test("stock navigation stays anchored across its workflows", async ({ page }) => {
  await page.goto("/inventory");
  const navigation = page.getByRole("navigation", { name: "Secondary navigation" });
  const initial = await navigation.boundingBox();
  expect(initial).not.toBeNull();

  for (const name of ["Stock history", "Count stock", "Plan a reorder", "Supplier orders", "View stock"]) {
    await navigation.getByRole("link", { name, exact: true }).click();
    await expect(navigation.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    const box = await navigation.boundingBox();
    expect(box?.x).toBe(initial?.x);
    expect(box?.y).toBe(initial?.y);
  }
});

test("product preview keeps a draft and completes units with the keyboard", async ({ page }) => {
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  await page.getByRole("menuitem", { name: "One product", exact: true }).click();
  await page.getByLabel("Product Name *", { exact: true }).fill("Draft keyboard check");
  const unit = page.getByRole("combobox", { name: "Count stock in", exact: true });
  await unit.fill("bott");
  await expect(page.getByRole("option", { name: "bottle", exact: true })).toBeVisible();
  await unit.press("Enter");
  await expect(unit).toHaveValue("bottle");
  await page.getByRole("button", { name: /^By item/ }).click();
  await expect(unit).toHaveValue("bottle");

  await page.reload();
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  await page.getByRole("menuitem", { name: "One product", exact: true }).click();
  await page.getByRole("button", { name: "Continue draft", exact: true }).click();
  await expect(page.getByLabel("Product Name *", { exact: true })).toHaveValue("Draft keyboard check");
  await expect(page.getByRole("combobox", { name: "Count stock in", exact: true })).toHaveValue("bottle");
});

test("workflows can open and close repeatedly", async ({ page }) => {
  await page.goto("/inventory");
  const trigger = page.getByRole("button", { name: "Workflows", exact: true }).first();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await trigger.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
  }
});

test("counter choices support arrow keys without moving focus away", async ({ page }) => {
  await page.goto("/");
  const retail = page.getByRole("radio", { name: "Retail", exact: true }).first();
  await expect(retail).toBeVisible();
  await retail.focus();
  await retail.press("ArrowRight");
  const wholesale = page.getByRole("radio", { name: "Wholesale", exact: true }).first();
  await expect(wholesale).toHaveAttribute("aria-checked", "true");
  await expect(wholesale).toBeFocused();
});

test("bulk products keep carton quantities in the entry table after reload", async ({ page }) => {
  await page.goto("/inventory");
  const openBulk = async () => {
    await page.getByRole("button", { name: "Add product", exact: true }).click();
    await page.getByRole("menuitem", { name: "Multiple products", exact: true }).click();
  };
  await openBulk();

  const table = page.getByRole("region", { name: "Product entry table" });
  const cell = (label: string, row = 1) => table.getByRole("textbox", { name: `Row ${row}, ${label}`, exact: true });
  await cell("Product").fill("KitKat");
  await cell("Buy each (Rs.)").fill("35");
  await cell("Sell each (Rs.)").fill("50");
  await page.getByRole("button", { name: "Add carton or pack details" }).click();
  await cell("Units per pack").fill("24");
  await cell("Opening stock").fill("5");
  const stockUnit = table.getByRole("combobox", { name: "Row 1, Stock unit", exact: true });
  await stockUnit.click();
  await page.getByRole("option", { name: "Carton", exact: true }).click();
  await expect(cell("Wholesale / pack (Rs.)")).toHaveAttribute("placeholder", "1200");
  await expect(table.getByText("120 pcs total", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cell("Opening stock")).toBeVisible();
  expect(await table.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1366, height: 850 });

  await page.reload();
  await openBulk();
  await page.getByRole("button", { name: "Continue draft", exact: true }).click();
  await expect(cell("Units per pack")).toHaveValue("24");
  await expect(cell("Opening stock")).toHaveValue("5");
  await expect(stockUnit).toContainText("Carton");
  await page.getByRole("button", { name: "Add row", exact: true }).click();
  await expect(cell("Product", 2)).toBeFocused();
  await page.getByRole("button", { name: "Save products", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "KitKat" }).getByText("120 pcs", { exact: true })).toBeVisible();
});

test("receive stock without a supplier and find both receipts in history", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory");
  const name = `Receive test ${Date.now()}`;
  const openReceipt = () => page.getByRole("button", { name: "Receive delivery", exact: true }).click();
  await openReceipt();
  const productChoice = page.getByRole("combobox", { name: "Product 1", exact: true });
  await productChoice.fill(name);
  await productChoice.press("Enter");
  await page.getByRole("spinbutton", { name: "Quantity", exact: true }).fill("10");
  await page.getByRole("spinbutton", { name: "Retail per unit (Rs.)", exact: true }).fill("50");
  await page.getByText("Add purchase cost", { exact: true }).click();
  await page.getByRole("spinbutton", { name: "Total cost for this item (Rs.)", exact: true }).fill("100");
  await page.getByRole("button", { name: "Save stock", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Receive a delivery" })).toBeHidden();

  await openReceipt();
  await page.getByRole("combobox", { name: "Product 1", exact: true }).fill(name);
  await page.getByRole("option", { name, exact: true }).click();
  const quantity = page.getByRole("spinbutton", { name: "Quantity", exact: true });
  await expect(quantity).toBeFocused();
  await quantity.fill("5");
  await expect(page.getByText("On hand 10 pcs · Receiving 5 pcs")).toBeVisible();
  await quantity.press("Enter");
  await expect(page.getByRole("combobox", { name: "Product 2", exact: true })).toBeFocused();
  await page.getByRole("checkbox", { name: /Use existing stock costs as estimates/ }).check();
  await page.getByRole("button", { name: "Save stock", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Receive a delivery" })).toBeHidden();

  await page.goto(`/inventory/history?q=${encodeURIComponent(name)}`);
  const receipts = page.getByRole("list", { name: "Stock movement history" }).getByRole("listitem").filter({ hasText: name });
  await expect(receipts).toHaveCount(2);
  await expect(receipts.first()).toContainText("+5 pcs");
  await expect(receipts.first()).toContainText("Stock cost estimated");
});
