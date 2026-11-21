import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function openBulk(page: Page) {
  await page.goto("/inventory");
  await page.getByText("Stock summary & tools", { exact: true }).click();
  await page.getByRole("button", { name: "Import products", exact: true }).click();
  return page.getByRole("dialog", { name: "Add multiple products", exact: true });
}

test("bulk products opens a large workspace with a live stock and price preview", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const dialog = await openBulk(page);
  await expect.poll(async () => (await dialog.boundingBox())!.height).toBeGreaterThan(900 * 0.9);
  const bounds = await dialog.boundingBox();
  expect(bounds!.width).toBeGreaterThan(1440 * 0.9);
  const entry = dialog.getByRole("region", { name: "Product entry table", exact: true });
  await entry.getByRole("textbox", { name: "Row 1, Product", exact: true }).fill("Preview biscuits");
  await entry.getByRole("textbox", { name: "Row 1, Cost / stock pack (Rs.)", exact: true }).fill("35");
  await entry.getByRole("textbox", { name: "Row 1, Sell / stock pack (Rs.)", exact: true }).fill("50");
  await entry.getByRole("textbox", { name: "Row 1, Opening stock", exact: true }).fill("24");
  const preview = dialog.getByRole("complementary", { name: "Product preview", exact: true });
  await expect(preview).toContainText("Preview biscuits");
  await expect(preview).toContainText("24 packet");
  await expect(preview).toContainText("Rs. 35.00");
  await expect(preview).toContainText("Rs. 50.00");
  const editorBounds = await entry.boundingBox();
  const previewBounds = await preview.boundingBox();
  expect(previewBounds!.x).toBeGreaterThan(editorBounds!.x + editorBounds!.width);
  await dialog.getByRole("button", { name: "Expand preview", exact: true }).click();
  await expect(entry.getByRole("textbox", { name: "Row 1, Product", exact: true })).toHaveValue("Preview biscuits");
  expect((await dialog.boundingBox())!.width).toBeGreaterThan(bounds!.width);
  await dialog.getByRole("button", { name: "Back to preview", exact: true }).click();
  await expect.poll(async () => Math.abs((await dialog.boundingBox())!.width - bounds!.width)).toBeLessThan(bounds!.width * 0.05);
});

for (const width of [320, 390, 820]) {
  test(`bulk workspace keeps actions reachable after scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    const dialog = await openBulk(page);
    const save = dialog.getByRole("button", { name: "Save products", exact: true });
    for (let row = 0; row < 7; row += 1) await dialog.getByRole("button", { name: "Add row", exact: true }).click();
    await expect(save).toBeInViewport();
    await expect(dialog.getByRole("heading", { name: "Add multiple products", exact: true })).toBeInViewport();
    const bounds = await dialog.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.width).toBeLessThanOrEqual(width);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(740);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
}

test("Enter moves through cells and creates a new row without saving the batch", async ({ page }) => {
  const dialog = await openBulk(page);
  const field = (name: string) => dialog.getByRole("textbox", { name, exact: true });
  const product = field("Row 1, Product");
  await product.fill("Keyboard biscuits");
  await product.press("Enter");
  await expect(dialog.getByRole("combobox", { name: "Row 1, Stock pack", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field("Row 1, Cost / stock pack (Rs.)")).toBeFocused();
  await field("Row 1, Cost / stock pack (Rs.)").fill("35");
  await page.keyboard.press("Enter");
  await expect(field("Row 1, Sell / stock pack (Rs.)")).toBeFocused();
  await field("Row 1, Sell / stock pack (Rs.)").fill("50");
  await page.keyboard.press("Shift+Enter");
  await expect(field("Row 1, Cost / stock pack (Rs.)")).toBeFocused();
  await field("Row 1, Opening stock").fill("24");
  await field("Row 1, Opening stock").press("Enter");
  await expect(field("Row 2, Product")).toBeFocused();
  await expect(dialog).toBeVisible();
  await expect(product).toHaveValue("Keyboard biscuits");
  const preview = dialog.getByRole("complementary", { name: "Product preview", exact: true });
  await expect(preview).toContainText("Rs. 840.00");
  await preview.getByRole("button", { name: "Edit row 1: Keyboard biscuits", exact: true }).click();
  await expect(product).toBeFocused();
  await expect(preview.locator('[data-active="true"]')).toContainText("Keyboard biscuits");
});

test("extra details expand beside their row and keep custom units in the preview", async ({ page }) => {
  const dialog = await openBulk(page);
  await dialog.getByRole("textbox", { name: "Row 1, Product", exact: true }).fill("Packet biscuits");
  await dialog.getByRole("textbox", { name: "Row 1, Cost / stock pack (Rs.)", exact: true }).fill("20");
  await dialog.getByRole("textbox", { name: "Row 1, Sell / stock pack (Rs.)", exact: true }).fill("30");
  await dialog.getByRole("textbox", { name: "Row 1, Opening stock", exact: true }).fill("12");
  await dialog.getByRole("button", { name: "Add row", exact: true }).click();
  await dialog.getByRole("button", { name: "More details for row 1", exact: true }).click();
  const details = dialog.getByRole("group", { name: "More details for row 1", exact: true });
  await expect(details).toBeVisible();
  expect(await details.evaluate((element) =>
    element.closest("tr")?.previousElementSibling?.id)).toBe("bulk-product-row-0");
  const unit = dialog.getByRole("combobox", { name: "Row 1, Stock pack", exact: true });
  await unit.fill("packet");
  await unit.press("Enter");
  const preview = dialog.getByRole("complementary", { name: "Product preview", exact: true });
  await expect(preview).toContainText("12 packet");
  await expect(preview).toContainText("Cost / packet");
  await expect(dialog.getByRole("button", { name: "More details for row 1", exact: true })).toHaveAttribute("aria-expanded", "true");
});

test("bulk pack entry labels full-pack pricing and keeps unit help connected", async ({ page }) => {
  const dialog = await openBulk(page);
  await dialog.getByRole("button", { name: "Add carton or pack details", exact: true }).click();
  await expect(dialog.locator("#bulk-pack-guide")).toContainText("one full carton or box");
  await dialog.getByRole("textbox", { name: "Row 1, Units per pack", exact: true }).fill("24");
  const packPrice = dialog.getByRole("textbox", { name: "Row 1, Sell / larger pack (Rs.)", exact: true });
  await packPrice.fill("1080");
  await expect(packPrice).toHaveAttribute("aria-describedby", "bulk-pack-guide");
  await expect(dialog).toContainText("Rs. 45.00 / packet");
  await dialog.getByRole("button", { name: "More details for row 1", exact: true }).click();
  const unit = dialog.getByRole("combobox", { name: "Row 1, Stock pack", exact: true });
  await expect(unit).toHaveAttribute("aria-describedby", "bulk-stock-unit-guide");
  await unit.fill("bottle");
  await unit.press("Enter");
  await expect(dialog).toContainText("Rs. 45.00 / bottle");
});
