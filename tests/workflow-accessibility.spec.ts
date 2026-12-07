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
    for (const width of [320, 390, 768, 1366, 1728]) {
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

  for (const name of ["Stock history", "Count stock", "View stock"]) {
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
  await page.getByLabel("Product Name *", { exact: true }).fill("Draft keyboard check");
  const unit = page.getByRole("combobox", { name: "Smallest recorded pack", exact: true });
  await unit.fill("car");
  await expect(page.getByRole("option", { name: "carton", exact: true })).toBeVisible();
  await unit.press("Enter");
  await expect(unit).toHaveValue("carton");

  await page.reload();
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  await page.getByRole("button", { name: "Continue draft", exact: true }).click();
  await expect(page.getByLabel("Product Name *", { exact: true })).toHaveValue("Draft keyboard check");
  await expect(page.getByRole("combobox", { name: "Smallest recorded pack", exact: true })).toHaveValue("carton");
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
  await page.locator('button:not([disabled])[title^="Add 1 "]').first().click();
  await page.getByRole("button", { name: /Proceed to Payment|View Bill & Checkout/ }).click();
  const cash = page.getByRole("radio", { name: "Cash", exact: true });
  await cash.focus();
  await cash.press("ArrowRight");
  const qr = page.getByRole("radio", { name: "QR Pay", exact: true });
  await expect(qr).toHaveAttribute("aria-checked", "true");
  await expect(qr).toBeFocused();
});

test("bulk products keep carton quantities in the entry table after reload", async ({ page }) => {
  await page.goto("/inventory");
  const openBulk = async () => {
    await page.getByText("Stock summary & tools", { exact: true }).click();
  await page.getByRole("button", { name: "Import products", exact: true }).click();
  };
  await openBulk();

  const table = page.getByRole("region", { name: "Product entry table" });
  const cell = (label: string, row = 1) => table.getByRole("textbox", { name: `Row ${row}, ${label}`, exact: true });
  await cell("Product").fill("KitKat");
  await cell("Cost / stock pack (Rs.)").fill("35");
  await cell("Sell / stock pack (Rs.)").fill("50");
  await page.getByRole("button", { name: "Add carton or pack details" }).click();
  const packType = table.getByRole("combobox", { name: "Row 1, Pack type", exact: true });
  await packType.fill("Carton");
  await packType.press("Enter");
  await cell("Units per pack").fill("24");
  await cell("Opening stock").fill("5");
  const stockUnit = table.getByRole("combobox", { name: "Row 1, Stock unit", exact: true });
  await stockUnit.click();
  await page.getByRole("option", { name: "Carton", exact: true }).click();
  await expect(cell("Sell / larger pack (Rs.)")).toHaveAttribute("placeholder", "1200");
  await expect(table.getByText("120 packet total", { exact: true })).toBeVisible();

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
  await expect(page.getByRole("row").filter({ hasText: "KitKat" }).getByText("120 packet", { exact: true })).toBeVisible();
});

test("record stock purchases and find both receipts in history", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory");
  const name = `Receive test ${Date.now()}`;
  const supplierName = `Receive supplier ${Date.now()}`;

  await page.getByRole("button", { name: "Add product", exact: true }).click();
  const productDialog = page.getByRole("dialog", { name: "Add New Product", exact: true });
  await productDialog.getByLabel("Product Name *", { exact: true }).fill(name);
  await productDialog.getByLabel("Selling price for 1 packet (Rs.)", { exact: true }).fill("50");
  await productDialog.getByRole("button", { name: "Save Product", exact: true }).click();
  await expect(productDialog).toBeHidden();

  const openReceipt = async () => {
    await page.goto("/inventory");
    await page.getByRole("searchbox", { name: "Search stock", exact: true }).fill(name);
    await page.getByRole("button", { name: `More actions for ${name}`, exact: true }).filter({ visible: true }).click();
    await page.getByRole("menuitem", { name: "Record purchase bill", exact: true }).click();
    await expect(page).toHaveURL(/\/bills\?record=1/);
    return page.getByRole("dialog", { name: "Record a purchase bill", exact: true });
  };

  let receipt = await openReceipt();
  await expect(receipt.getByRole("combobox", { name: "Product 1", exact: true })).toHaveValue(name);
  const supplier = receipt.getByRole("combobox", { name: "Choose supplier", exact: true });
  await supplier.fill(supplierName);
  await supplier.press("Enter");
  await expect(supplier).toHaveValue(supplierName);
  await receipt.getByLabel("Supplier bill number", { exact: true }).fill("R-1001");
  await receipt.getByLabel("Quantity", { exact: true }).fill("10");
  await receipt.getByLabel("Total cost for this item (Rs.)", { exact: true }).fill("100");
  await receipt.getByRole("button", { name: "Save purchase & receive stock", exact: true }).click();
  await expect(receipt).toBeHidden();

  receipt = await openReceipt();
  await expect(receipt.getByRole("combobox", { name: "Product 1", exact: true })).toHaveValue(name);
  await expect(receipt.getByText(/On hand 10 packet/)).toBeVisible();
  const secondSupplier = receipt.getByRole("combobox", { name: "Choose supplier", exact: true });
  await secondSupplier.fill(supplierName);
  await secondSupplier.press("Enter");
  await expect(secondSupplier).toHaveValue(supplierName);
  await receipt.getByLabel("Supplier bill number", { exact: true }).fill("R-1002");
  await receipt.getByLabel("Quantity", { exact: true }).fill("5");
  await expect(receipt.getByText(/Receiving 5 packet/)).toBeVisible();
  await receipt.getByLabel("Total cost for this item (Rs.)", { exact: true }).fill("50");
  await receipt.getByLabel("Total cost for this item (Rs.)", { exact: true }).press("Enter");
  await expect(receipt.getByRole("combobox", { name: "Product 2", exact: true })).toBeFocused();
  await receipt.getByRole("button", { name: "Save purchase & receive stock", exact: true }).click();
  await expect(receipt).toBeHidden();

  await page.goto(`/inventory/history?q=${encodeURIComponent(name)}`);
  const receipts = page.getByRole("list", { name: "Stock movement history" }).getByRole("listitem").filter({ hasText: name });
  await expect(receipts).toHaveCount(2);
  await expect(receipts.first()).toContainText("+5 packet");
  await expect(receipts.first()).toContainText(supplierName);
});
