import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function openProduct(page: Page) {
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  await page.getByRole("menuitem", { name: "One product", exact: true }).click();
  return page.getByRole("dialog", { name: "Add New Product", exact: true });
}

const cases = [
  { kind: "item", name: "Entry packets 500 g", card: "By item", unit: "pcs", pack: "Carton", factor: "24", quantity: "2", loose: "3", cost: "960", sale: "45", total: "51", baseCost: "40.00" },
  { kind: "weight", name: "Entry loose rice", card: "By weight", unit: "kg", pack: "Bag", factor: "25", quantity: "2", loose: "3", cost: "2500", sale: "120", total: "53", baseCost: "100.00" },
  { kind: "volume", name: "Entry loose oil", card: "By volume", unit: "liter", pack: "Bottle", factor: "0.5", quantity: "6", loose: "0.25", cost: "50", sale: "140", total: "3.25", baseCost: "100.00" },
];

for (const item of cases) {
  test(`add ${item.kind} stock in buying packs without manual conversion`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: item.kind === "weight" ? 390 : 1366, height: 844 });
    const dialog = await openProduct(page);
    await dialog.getByLabel("Product Name *", { exact: true }).fill(item.name);
    await dialog.getByRole("button", { name: new RegExp(`^${item.card}`) }).click();
    if (item.kind === "weight") await page.screenshot({ path: testInfo.outputPath("product-entry-phone-top.png") });
    await dialog.getByRole("button", { name: "Add buying pack", exact: true }).click();
    await dialog.getByRole("combobox", { name: "Pack name", exact: true }).fill(item.pack);
    await dialog.getByRole("combobox", { name: "Pack name", exact: true }).press("Enter");
    await dialog.getByLabel(`${item.unit} in one ${item.pack}`, { exact: true }).fill(item.factor);
    await expect(dialog.getByLabel("Do you also sell this pack?", { exact: true })).toHaveValue("PURCHASE");
    await dialog.getByLabel(`Number of ${item.pack}`, { exact: true }).fill(item.quantity);
    await dialog.getByLabel(`Extra loose ${item.unit}`, { exact: true }).fill(item.loose);
    await dialog.getByLabel(`Cost of 1 ${item.pack} (Rs.)`, { exact: true }).fill(item.cost);
    await dialog.getByLabel(`Selling price for 1 ${item.unit} (Rs.)`, { exact: true }).fill(item.sale);
    const summary = dialog.getByRole("region", { name: "Product summary", exact: true });
    await expect(summary).toContainText(`${item.total} ${item.unit}`);
    await expect(summary).toContainText(`Rs. ${item.baseCost} / ${item.unit}`);
    await summary.scrollIntoViewIfNeeded();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`product-entry-${item.kind}-review.png`) });
    await dialog.getByRole("button", { name: "Save Product", exact: true }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("searchbox", { name: "Search stock", exact: true }).fill(item.name);
    const row = item.kind === "weight"
      ? page.getByRole("list", { name: "Product stock", exact: true }).getByRole("listitem").filter({ hasText: item.name })
      : page.getByRole("table").getByRole("row").filter({ hasText: item.name });
    await expect(row).toContainText(`${item.total}`);
    // Confirm the saved model is editable without re-denominating its stock.
    await page.setViewportSize({ width: 1366, height: 844 });
    const tableRow = page.getByRole("table").getByRole("row").filter({ hasText: item.name });
    await tableRow.getByRole("button", { name: `More actions for ${item.name}`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Edit Details", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Edit Product", exact: true });
    await expect(edit.getByRole("button", { name: new RegExp(`^${item.card}`) })).toBeDisabled();
    await expect(edit).toContainText("Editing a product does not change stock.");
    await expect(edit.getByLabel("Do you also sell this pack?", { exact: true })).toHaveValue("PURCHASE");
    await expect(edit.getByLabel(`Cost of 1 ${item.pack} (Rs.)`, { exact: true })).toHaveValue(item.cost);
    await page.keyboard.press("Escape");
    await tableRow.getByRole("button", { name: "Receive stock", exact: true }).click();
    const receiving = page.getByRole("dialog", { name: "Receive stock", exact: true });
    await expect(receiving.getByLabel("Unit", { exact: true })).toHaveValue(item.pack);
    await receiving.getByLabel("Quantity", { exact: true }).fill("2");
    await expect(receiving.getByText("Stock after saving")).toContainText(`${Number(item.total) + 2 * Number(item.factor)} ${item.unit}`);
  });
}

test("product drafts keep the buying unit, quantities and original purchase price", async ({ page }) => {
  let dialog = await openProduct(page);
  await dialog.getByLabel("Product Name *", { exact: true }).fill("Entry draft rice");
  await dialog.getByRole("button", { name: /^By weight/ }).click();
  await dialog.getByRole("button", { name: "Add buying pack", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Pack name", exact: true }).fill("Bag");
  await dialog.getByLabel("kg in one Bag", { exact: true }).fill("25");
  await dialog.getByLabel("Number of Bag", { exact: true }).fill("2");
  await dialog.getByLabel("Extra loose kg", { exact: true }).fill("3");
  await dialog.getByLabel("Cost of 1 Bag (Rs.)", { exact: true }).fill("2500");
  dialog = await openProduct(page);
  await dialog.getByRole("button", { name: "Continue draft", exact: true }).click();
  await expect(dialog.getByRole("button", { name: /^By weight/ })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByLabel("Number of Bag", { exact: true })).toHaveValue("2");
  await expect(dialog.getByLabel("Extra loose kg", { exact: true })).toHaveValue("3");
  await expect(dialog.getByLabel("Cost of 1 Bag (Rs.)", { exact: true })).toHaveValue("2500");
  await expect(dialog.getByRole("region", { name: "Product summary", exact: true })).toContainText("53 kg");
});

test("renaming and removing a buying pack preserves the total stock and cost", async ({ page }) => {
  const dialog = await openProduct(page);
  await dialog.getByRole("button", { name: /^By weight/ }).click();
  await dialog.getByRole("button", { name: "Add buying pack", exact: true }).click();
  const packName = dialog.getByRole("combobox", { name: "Pack name", exact: true });
  await packName.fill("Bag");
  await dialog.getByLabel("kg in one Bag", { exact: true }).fill("25");
  await dialog.getByLabel("Number of Bag", { exact: true }).fill("2");
  await dialog.getByLabel("Extra loose kg", { exact: true }).fill("3");
  await dialog.getByLabel("Cost of 1 Bag (Rs.)", { exact: true }).fill("2500");
  await packName.fill("Sack");
  await packName.press("Enter");
  const summary = dialog.getByRole("region", { name: "Product summary", exact: true });
  await expect(summary).toContainText("53 kg");
  await expect(dialog.getByLabel("Cost of 1 Sack (Rs.)", { exact: true })).toHaveValue("2500");
  await dialog.getByLabel("kg in one Sack", { exact: true }).fill("50");
  await expect(summary).toContainText("103 kg");
  await expect(summary).toContainText("Rs. 50.00 / kg");
  await dialog.getByRole("button", { name: "Remove pack", exact: true }).click();
  await expect(dialog.getByLabel("Number of kg", { exact: true })).toHaveValue("103");
  await expect(dialog.getByLabel("Cost of 1 kg (Rs.)", { exact: true })).toHaveValue("50");
});

test("whole-pack wholesale products keep their pack price and counter default", async ({ page }) => {
  const dialog = await openProduct(page);
  await dialog.getByLabel("Product Name *", { exact: true }).fill("Entry wholesale box");
  await dialog.getByRole("button", { name: "Add buying pack", exact: true }).click();
  const pack = dialog.getByRole("combobox", { name: "Pack name", exact: true });
  await pack.fill("Box");
  await pack.press("Enter");
  await dialog.getByLabel("pcs in one Box", { exact: true }).fill("12");
  await dialog.getByLabel("Number of Box", { exact: true }).fill("2");
  await dialog.getByLabel("Cost of 1 Box (Rs.)", { exact: true }).fill("120");
  await dialog.getByLabel("Do you also sell this pack?", { exact: true }).selectOption("WHOLESALE");
  await dialog.getByLabel("Wholesale price for 1 Box (Rs.)", { exact: true }).fill("180");
  await dialog.getByText("Wholesale & selling options", { exact: true }).click();
  await dialog.getByLabel("Sell As", { exact: true }).click();
  await page.getByRole("option", { name: "Wholesale only", exact: true }).click();
  await expect(dialog.getByRole("region", { name: "Product summary", exact: true })).toContainText("Rs. 180.00 / Box");
  await dialog.getByRole("button", { name: "Save Product", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/");
  await page.getByRole("radio", { name: "Wholesale", exact: true }).click();
  await page.getByRole("textbox", { name: "Search products by name or barcode", exact: true }).fill("Entry wholesale box");
  await page.getByRole("button", { name: "Add one Box of Entry wholesale box", exact: true }).click();
  const payment = page.getByRole("button", { name: /^Proceed to Payment/ });
  await expect(payment).toBeEnabled();
  await expect(payment).toContainText("Rs. 180.00");
});

test("product errors appear inside the form and can be corrected", async ({ page }) => {
  const dialog = await openProduct(page);
  await dialog.getByLabel("Product Name *", { exact: true }).fill("Entry pack correction");
  for (const size of ["12", "24"]) {
    await dialog.getByRole("button", { name: "Add buying pack", exact: true }).click();
    const pack = dialog.getByRole("combobox", { name: "Pack name", exact: true }).last();
    await pack.fill("Carton");
    await pack.press("Enter");
    await dialog.getByLabel("pcs in one Carton", { exact: true }).last().fill(size);
  }
  await dialog.getByLabel("Selling price for 1 pcs (Rs.)", { exact: true }).fill("20");
  await dialog.getByRole("button", { name: "Save Product", exact: true }).click();
  const error = dialog.getByRole("alert");
  await expect(error).toContainText('Unit "Carton" is listed twice.');
  await expect(error).toBeFocused();
  await dialog.getByRole("button", { name: "Remove pack", exact: true }).last().click();
  await dialog.getByRole("button", { name: "Save Product", exact: true }).click();
  await expect(dialog).toBeHidden();
});

for (const width of [320, 390, 820, 1440]) {
  test(`product workspace keeps its header and actions visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const dialog = await openProduct(page);
    const name = dialog.getByLabel("Product Name *", { exact: true });
    await name.fill("Workspace preview rice");
    const bounds = await dialog.boundingBox();
    expect(bounds!.width).toBeGreaterThan(width * 0.9);
    expect(bounds!.height).toBeGreaterThan(844 * 0.9);
    await dialog.getByRole("region", { name: "Product summary", exact: true }).scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("heading", { name: "Add New Product", exact: true })).toBeInViewport();
    await expect(dialog.getByRole("button", { name: "Save Product", exact: true })).toBeInViewport();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await dialog.getByRole("button", { name: "Expand preview", exact: true }).click();
    await expect(name).toHaveValue("Workspace preview rice");
    await dialog.getByRole("button", { name: "Back to preview", exact: true }).click();
    await expect(name).toHaveValue("Workspace preview rice");
    if (width < 768) {
      expect(await name.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
    }
    if (width >= 1280) {
      const summary = dialog.getByRole("region", { name: "Product summary", exact: true });
      await expect(summary).toContainText("Workspace preview rice");
      await dialog.getByRole("button", { name: "3 · Selling price", exact: true }).click();
      await expect(dialog.getByLabel("Selling price for 1 pcs (Rs.)", { exact: true })).toBeFocused();
      await expect(summary).toBeInViewport();
      await dialog.getByRole("button", { name: "1 · Product details", exact: true }).click();
      await expect(name).toBeFocused();
    }
  });
}

test("buying pack preview explains wholesale totals and their per-unit price", async ({ page }) => {
  const dialog = await openProduct(page);
  await dialog.getByRole("button", { name: "Add buying pack", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Pack name", exact: true }).fill("Carton");
  await dialog.getByLabel("pcs in one Carton", { exact: true }).fill("24");
  await dialog.getByLabel("Do you also sell this pack?", { exact: true }).selectOption("WHOLESALE");
  await dialog.getByLabel("Wholesale price for 1 Carton (Rs.)", { exact: true }).fill("1080");
  await expect(dialog).toContainText("Stock conversion: 1 Carton = 24 pcs.");
  await expect(dialog).toContainText("Rs. 45.00 / pcs");
  await expect(dialog).toContainText("used when the counter is in wholesale mode");
});

test("delivery workspace keeps actions visible through a long receipt", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Receive delivery", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Receive a delivery", exact: true });
  for (let row = 1; row <= 8; row += 1) {
    const product = dialog.getByRole("combobox", { name: `Product ${row}`, exact: true });
    await product.fill("Eggs");
    await product.press("Enter");
    await dialog.getByLabel("Quantity", { exact: true }).nth(row - 1).fill("1");
    if (row < 8) await dialog.getByRole("button", { name: "Add item", exact: true }).click();
  }
  await expect(dialog.getByRole("heading", { name: "Receive a delivery", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Save stock", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Close", exact: true }).first()).toBeInViewport();
  await expect(dialog).toContainText("8 items to receive");
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});

for (const width of [320, 1440]) {
  test(`stock receipt preview and fixed actions fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/inventory");
    await page.getByRole("searchbox", { name: "Search stock", exact: true }).fill("Eggs");
    await page.getByRole("button", { name: "Receive stock", exact: true }).filter({ visible: true }).click();
    const dialog = page.getByRole("dialog", { name: "Receive stock", exact: true });
    const preview = dialog.getByRole("complementary", { name: "Stock change preview", exact: true });
    await expect(preview).toContainText("Current stock");
    await dialog.getByLabel("Unit", { exact: true }).selectOption("Dozen");
    await dialog.getByLabel("Quantity", { exact: true }).fill("2");
    await expect(preview).toContainText("1 Dozen = 12 pcs");
    await expect(preview).toContainText("24 pcs");
    await dialog.getByText("Purchase cost & supplier", { exact: true }).click();
    const cost = dialog.getByLabel("Total paid to supplier for this receipt (Rs.)", { exact: true });
    await cost.fill("-1");
    await expect(cost).toHaveAttribute("aria-invalid", "true");
    await expect(dialog.getByRole("button", { name: "Save received stock", exact: true })).toBeDisabled();
    await cost.fill("240");
    await expect(dialog.getByRole("button", { name: "Save received stock", exact: true })).toBeEnabled();
    await preview.scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("heading", { name: "Receive stock", exact: true })).toBeInViewport();
    await expect(dialog.getByRole("button", { name: "Save received stock", exact: true })).toBeInViewport();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  });
}

test("stock corrections explain negative stock before saving", async ({ page }) => {
  await page.goto("/inventory");
  await page.getByRole("searchbox", { name: "Search stock", exact: true }).fill("Eggs");
  await page.getByRole("button", { name: "More actions for Eggs", exact: true }).filter({ visible: true }).click();
  await page.getByRole("menuitem", { name: "Adjust Stock", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Adjust stock", exact: true });
  const quantity = dialog.getByLabel("Quantity", { exact: true });
  await quantity.fill("1000000");
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await expect(dialog).toContainText("Stock can’t go below zero.");
  await expect(dialog.getByRole("button", { name: "Save adjustment", exact: true })).toBeDisabled();
  await dialog.getByLabel("What happened?", { exact: true }).selectOption("INCREASE");
  await expect(quantity).not.toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByRole("button", { name: "Save adjustment", exact: true })).toBeEnabled();
});

test("customer entry focuses inline errors and resets for the next customer", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/khata");
  await page.getByRole("button", { name: "Add Customer", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add New Customer", exact: true });
  const name = dialog.getByLabel("Customer name", { exact: true });
  const phone = dialog.getByLabel("Phone number", { exact: true });
  const limit = dialog.getByLabel("Credit limit (Rs.)", { exact: true });
  await dialog.getByRole("button", { name: "Save Customer", exact: true }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await name.fill(`Workspace customer ${Date.now()}`);
  await dialog.getByRole("button", { name: "Save & Add Another", exact: true }).click();
  await expect(phone).toBeFocused();
  await phone.fill("9800000062");
  await limit.fill("-1");
  await dialog.getByRole("button", { name: "Save Customer", exact: true }).click();
  await expect(limit).toBeFocused();
  await expect(limit).toHaveAttribute("aria-invalid", "true");
  await limit.fill("500");
  await expect(dialog.getByRole("complementary", { name: "Customer preview", exact: true })).toContainText("Rs. 500.00");
  await dialog.getByRole("button", { name: "Save & Add Another", exact: true }).click();
  await expect(name).toHaveValue("");
  await expect(name).toBeFocused();
  await expect(phone).toHaveValue("");
  await expect(dialog.getByRole("button", { name: "Save Customer", exact: true })).toBeInViewport();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});

for (const width of [320, 1440]) {
  test(`purchase bills keep actions visible and focus invalid fields at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/bills");
    await page.getByRole("button", { name: "Enter bill manually", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "New bill", exact: true });
    const save = dialog.getByRole("button", { name: "Save bill", exact: true });
    const vendor = dialog.getByLabel("Vendor (bill from)", { exact: true });
    const pan = dialog.getByLabel("Vendor PAN", { exact: true });
    const total = dialog.getByLabel("Bill total (Rs.)", { exact: true });
    await save.click();
    await expect(vendor).toBeFocused();
    await expect(vendor).toHaveAttribute("aria-invalid", "true");
    await vendor.fill("Preview purchase depot");
    await pan.fill("123");
    await save.click();
    await expect(pan).toBeFocused();
    await expect(pan).toHaveAttribute("aria-invalid", "true");
    await pan.fill("301234567");
    await dialog.getByLabel("Taxable amount (Rs.)", { exact: true }).fill("100");
    await dialog.getByLabel("VAT (Rs.)", { exact: true }).fill("13");
    await total.fill("1..2");
    await save.click();
    await expect(total).toBeFocused();
    await expect(total).toHaveAttribute("aria-invalid", "true");
    await total.fill("113");
    const preview = dialog.getByRole("complementary", { name: "Purchase bill preview", exact: true });
    await expect(preview).toContainText("Preview purchase depot");
    await expect(preview).toContainText("Rs. 113.00");
    await preview.scrollIntoViewIfNeeded();
    await expect(save).toBeInViewport();
    await expect(dialog.getByRole("heading", { name: "New bill", exact: true })).toBeInViewport();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  });
}
