import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function openProduct(page: Page) {
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  return page.getByRole("dialog", { name: "Add New Product", exact: true });
}

async function chooseStockUnit(dialog: Locator, unit: string) {
  const base = dialog.getByRole("combobox", { name: "Smallest recorded pack", exact: true });
  await base.fill(unit);
  await base.press("Enter");
  await expect(base).toHaveValue(unit);
}

async function addLargerPack(dialog: Locator, pack: string) {
  await dialog.getByRole("button", { name: "Add larger pack", exact: true }).click();
  const name = dialog.getByRole("combobox", { name: "Pack name", exact: true }).last();
  await name.fill(pack);
  await name.press("Enter");
}

const cases = [
  { kind: "item", name: "Entry packets 500 g", unit: "pcs", pack: "Carton", factor: "24", quantity: "2", loose: "3", cost: "960", sale: "45", total: "51", baseCost: "40.00" },
  { kind: "weight", name: "Entry loose rice", unit: "kg", pack: "Bag", factor: "25", quantity: "2", loose: "3", cost: "2500", sale: "120", total: "53", baseCost: "100.00" },
  { kind: "volume", name: "Entry loose oil", unit: "liter", pack: "Bottle", factor: "2", quantity: "6", loose: "0.25", cost: "50", sale: "140", total: "12.25", baseCost: "25.00" },
];

for (const item of cases) {
  test(`add ${item.kind} stock in buying packs without manual conversion`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: item.kind === "weight" ? 390 : 1366, height: 844 });
    const dialog = await openProduct(page);
    await dialog.getByLabel("Product Name *", { exact: true }).fill(item.name);
    await chooseStockUnit(dialog, item.unit);
    if (item.kind === "weight") await page.screenshot({ path: testInfo.outputPath("product-entry-phone-top.png") });
    await addLargerPack(dialog, item.pack);
    await dialog.getByLabel(`${item.unit} in one ${item.pack}`, { exact: true }).fill(item.factor);
    await expect(dialog.getByLabel("How is this pack used?", { exact: true })).toHaveValue("WHOLESALE");
    if (item.kind === "volume") {
      await dialog.getByLabel("Enter current stock as", { exact: true }).selectOption("Bottle");
      await dialog.getByLabel("Purchase cost is for", { exact: true }).selectOption("Bottle");
    }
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
    await expect(row).toContainText(item.total);
    // Confirm the saved model is editable without re-denominating its stock.
    await page.setViewportSize({ width: 1366, height: 844 });
    const tableRow = page.getByRole("table").getByRole("row").filter({ hasText: item.name });
    await tableRow.getByRole("button", { name: `More actions for ${item.name}`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Edit Details", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Edit Product", exact: true });
    await expect(edit.getByRole("combobox", { name: "Smallest recorded pack", exact: true })).toBeDisabled();
    await expect(edit).toContainText("Editing a product does not change stock.");
    await expect(edit.getByLabel("How is this pack used?", { exact: true })).toHaveValue("WHOLESALE");
    await expect(edit.getByLabel(`Cost of 1 ${item.pack} (Rs.)`, { exact: true })).toHaveValue(item.cost);
    await page.keyboard.press("Escape");
    await tableRow.getByRole("button", { name: `More actions for ${item.name}`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Record purchase bill", exact: true }).click();
    await expect(page).toHaveURL(/\/bills\?record=1/);
    const receiving = page.getByRole("dialog", { name: "Record a purchase bill", exact: true });
    await expect(receiving.getByLabel("Buying pack", { exact: true })).toHaveValue(item.pack);
    await receiving.getByLabel("Quantity", { exact: true }).fill("2");
    await expect(receiving.getByText("Stock after saving", { exact: false })).toContainText(`${Number(item.total) + 2 * Number(item.factor)} ${item.unit}`);
  });
}

test("product drafts keep the buying unit, quantities and original purchase price", async ({ page }) => {
  let dialog = await openProduct(page);
  await dialog.getByLabel("Product Name *", { exact: true }).fill("Entry draft rice");
  await chooseStockUnit(dialog, "kg");
  await addLargerPack(dialog, "Bag");
  await dialog.getByLabel("kg in one Bag", { exact: true }).fill("25");
  await dialog.getByLabel("Number of Bag", { exact: true }).fill("2");
  await dialog.getByLabel("Extra loose kg", { exact: true }).fill("3");
  await dialog.getByLabel("Cost of 1 Bag (Rs.)", { exact: true }).fill("2500");
  await expect(dialog.getByLabel("Extra loose kg", { exact: true })).toHaveValue("3");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("kirana:draft:product:new") ?? "null")?.stockEntry?.loose)).toBe("3");
  dialog = await openProduct(page);
  await dialog.getByRole("button", { name: "Continue draft", exact: true }).click();
  await expect(dialog.getByRole("combobox", { name: "Smallest recorded pack", exact: true })).toHaveValue("kg");
  await expect(dialog.getByLabel("Number of Bag", { exact: true })).toHaveValue("2");
  await expect(dialog.getByLabel("Extra loose kg", { exact: true })).toHaveValue("3");
  await expect(dialog.getByLabel("Cost of 1 Bag (Rs.)", { exact: true })).toHaveValue("2500");
  await expect(dialog.getByRole("region", { name: "Product summary", exact: true })).toContainText("53 kg");
});

test("renaming and removing a buying pack preserves the total stock and cost", async ({ page }) => {
  const dialog = await openProduct(page);
  await chooseStockUnit(dialog, "kg");
  await dialog.getByRole("button", { name: "Add larger pack", exact: true }).click();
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
  await chooseStockUnit(dialog, "pcs");
  await addLargerPack(dialog, "Box");
  await dialog.getByLabel("pcs in one Box", { exact: true }).fill("12");
  await dialog.getByLabel("Number of Box", { exact: true }).fill("2");
  await dialog.getByLabel("Cost of 1 Box (Rs.)", { exact: true }).fill("120");
  await dialog.getByLabel("How is this pack used?", { exact: true }).selectOption("WHOLESALE");
  await dialog.getByLabel("Selling price for 1 Box (Rs.)", { exact: true }).fill("180");
  await expect(dialog.getByRole("region", { name: "Product summary", exact: true })).toContainText("Rs. 180.00 / Box");
  await dialog.getByRole("button", { name: "Save Product", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/");
  await page.getByRole("textbox", { name: "Search products by name or barcode", exact: true }).fill("Entry wholesale box");
  await page.getByRole("button", { name: "Add one Box of Entry wholesale box", exact: true }).click();
  const payment = page.getByRole("button", { name: /^Proceed to Payment/ });
  await expect(payment).toBeEnabled();
  await expect(page.locator("[data-cart-footer]")).toContainText("Rs. 180.00");
});

test("product errors appear inside the form and can be corrected", async ({ page }) => {
  const dialog = await openProduct(page);
  await dialog.getByLabel("Product Name *", { exact: true }).fill("Entry pack correction");
  await dialog.getByRole("button", { name: "Add larger pack", exact: true }).click();
  await dialog.getByLabel("packet in one pack", { exact: true }).fill("12");
  await dialog.getByLabel("Selling price for 1 packet (Rs.)", { exact: true }).fill("20");
  await dialog.getByRole("button", { name: "Save Product", exact: true }).click();
  const error = dialog.getByRole("alert");
  await expect(error).toContainText("Enter a name and size for each pack, or remove the empty row.");
  await expect(error).toBeFocused();
  await dialog.getByRole("button", { name: "Remove pack", exact: true }).click();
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
    expect(bounds!.width).toBeGreaterThan(width * (width <= 390 ? 0.85 : 0.9));
    expect(bounds!.height).toBeGreaterThan(844 * 0.9);
    await dialog.getByRole("region", { name: "Product summary", exact: true }).scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("heading", { name: "Add New Product", exact: true })).toBeInViewport();
    await expect(dialog.getByRole("button", { name: "Save Product", exact: true })).toBeInViewport();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await name.inputValue()).toBe("Workspace preview rice");
    if (width < 768) {
      expect(await name.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
    }
    if (width >= 1280) {
      const summary = dialog.getByRole("region", { name: "Product summary", exact: true });
      await expect(summary).toContainText("Workspace preview rice");
      await dialog.getByRole("button", { name: "3 · Selling price", exact: true }).click();
      await expect(dialog.getByLabel("Selling price for 1 packet (Rs.)", { exact: true })).toBeFocused();
      await expect(summary).toBeInViewport();
      await dialog.getByRole("button", { name: "1 · Product details", exact: true }).click();
      await expect(name).toBeFocused();
    }
  });
}

test("buying pack preview explains wholesale totals and their per-unit price", async ({ page }) => {
  const dialog = await openProduct(page);
  await chooseStockUnit(dialog, "pcs");
  await addLargerPack(dialog, "Carton");
  await dialog.getByLabel("pcs in one Carton", { exact: true }).fill("24");
  await dialog.getByLabel("How is this pack used?", { exact: true }).selectOption("WHOLESALE");
  await dialog.getByLabel("Selling price for 1 Carton (Rs.)", { exact: true }).fill("1080");
  await expect(dialog).toContainText("Stock conversion: 1 Carton = 24 pcs.");
  await expect(dialog).toContainText("Rs. 45.00 / pcs");
});

test("delivery workspace keeps actions visible through a long receipt", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto("/bills?record=1");
  const dialog = page.getByRole("dialog", { name: "Record a purchase bill", exact: true });
  for (let row = 1; row <= 8; row += 1) {
    const product = dialog.getByRole("combobox", { name: `Product ${row}`, exact: true });
    await product.fill("Eggs");
    await product.press("Enter");
    await dialog.getByLabel("Quantity", { exact: true }).nth(row - 1).fill("1");
    if (row < 8) await dialog.getByRole("button", { name: "Add item", exact: true }).click();
  }
  await expect(dialog.getByRole("heading", { name: "Record a purchase bill", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Save purchase & receive stock", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Close", exact: true }).first()).toBeInViewport();
  await expect(dialog.getByLabel("Quantity", { exact: true })).toHaveCount(8);
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});

for (const width of [320, 1440]) {
  test(`stock receipt preview and fixed actions fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/inventory");
    await page.getByRole("searchbox", { name: "Search stock", exact: true }).fill("Eggs");
    await page.getByRole("button", { name: "More actions for Eggs", exact: true }).filter({ visible: true }).click();
    await page.getByRole("menuitem", { name: "Record purchase bill", exact: true }).click();
    await expect(page).toHaveURL(/\/bills\?record=1/);
    const dialog = page.getByRole("dialog", { name: "Record a purchase bill", exact: true });
    await dialog.getByLabel("Buying pack", { exact: true }).selectOption("pcs");
    await dialog.getByLabel("Quantity", { exact: true }).fill("2");
    const onHand = Number((await dialog.getByText(/On hand/).textContent())?.match(/On hand\s+([\d,.]+)/)?.[1].replaceAll(",", ""));
    const afterSaving = dialog.getByText("Stock after saving", { exact: false });
    await expect(afterSaving).toContainText(new Intl.NumberFormat("en-IN").format(onHand + 2));
    await expect(afterSaving).toContainText("pcs");
    const save = dialog.getByRole("button", { name: "Save purchase & receive stock", exact: true });
    // Earlier workflows may have linked Eggs to a supplier. This assertion
    // specifically checks the no-supplier state, so establish it explicitly.
    const clearSupplier = dialog.getByRole("button", { name: /^Clear supplier / });
    if (await clearSupplier.count()) await clearSupplier.click();
    await expect(dialog.getByLabel("Choose supplier", { exact: true })).toHaveValue("");
    await expect(save).toBeDisabled();
    await expect(dialog.getByRole("heading", { name: "Record a purchase bill", exact: true })).toBeInViewport();
    await expect(save).toBeInViewport();
    await expect(dialog.getByRole("button", { name: "Close", exact: true }).last()).toBeInViewport();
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
  await dialog.getByText("Address & credit limit · Optional", { exact: true }).click();
  await limit.fill("-1");
  await dialog.getByText("Address & credit limit · Optional", { exact: true }).click();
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
    await page.getByText("Purchase totals & photo storage", { exact: false }).click();
    await page.getByRole("button", { name: "File bill only", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "New bill", exact: true });
    const save = dialog.getByRole("button", { name: "Save bill", exact: true });
    const vendor = dialog.getByLabel("Vendor (bill from)", { exact: true });
    const pan = dialog.getByLabel("Vendor PAN", { exact: true });
    const total = dialog.getByLabel("Bill total (Rs.)", { exact: true });
    await save.click();
    await expect(vendor).toBeFocused();
    await expect(vendor).toHaveAttribute("aria-invalid", "true");
    await expect(vendor).toHaveAccessibleDescription("Who is the bill from? Enter the vendor name.");
    await vendor.fill("Preview purchase depot");
    await pan.fill("123");
    await save.click();
    await expect(pan).toBeFocused();
    await expect(pan).toHaveAttribute("aria-invalid", "true");
    await expect(pan).toHaveAccessibleDescription("A PAN is 9 digits — check the number printed on the bill.");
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

test("archive and restore empty products without deleting the catalogue record", async ({ page }) => {
  const name = "Lifecycle test packet";
  const dialog = await openProduct(page);
  await dialog.getByLabel("Product Name *", { exact: true }).fill(name);
  await dialog.getByRole("checkbox", { name: "Track stock only — set selling prices later" }).check();
  await dialog.getByLabel("Number of packet", { exact: true }).fill("0");
  await dialog.getByRole("button", { name: "Save Product", exact: true }).click();
  await expect(dialog).toBeHidden();
  const search = page.getByRole("searchbox", { name: "Search stock", exact: true });
  await search.fill(name);
  const actions = page.getByRole("button", { name: `More actions for ${name}`, exact: true }).filter({ visible: true });
  await actions.click();
  await page.getByRole("menuitem", { name: "Archive product", exact: true }).click();
  await page.getByRole("dialog", { name: `Archive ${name}?` }).getByRole("button", { name: "Archive product", exact: true }).click();
  await expect(actions).toHaveCount(0);
  await page.getByRole("button", { name: /^Archived \(/ }).click();
  await expect(actions).toBeVisible();
  await actions.click();
  await page.getByRole("menuitem", { name: "Restore product", exact: true }).click();
  await page.getByRole("dialog", { name: `Restore ${name}?` }).getByRole("button", { name: "Restore product", exact: true }).click();
  await expect(actions).toHaveCount(0);
  await page.getByRole("button", { name: /^All \(/ }).click();
  await expect(actions).toBeVisible();
});
