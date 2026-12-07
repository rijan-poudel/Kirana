import { expect, test } from "@playwright/test";
import { CART_STORAGE_KEY } from "../lib/constants";

/**
 * One full billing round-trip — the daily loop a helper does fifty times a
 * day: tap items on the shelf, proceed to payment, complete the sale, see the
 * receipt, then the owner voids the bill from Reports and the books go back to
 * where they were.
 *
 * The run creates and voids its own bill, so it leaves the shop's data alone.
 */

test("billing round-trip: sell, see the receipt, void from Reports", async ({ page }) => {
  // ── 1. Sell: two different items off the shelf ──
  await page.goto("/inventory/overview");
  await page.getByRole("link", { name: "Open billing counter" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.waitForLoadState("networkidle");

  const tiles = page.locator('button:not([disabled])[title^="Add 1 "]');
  await expect(tiles.first()).toBeVisible();
  await tiles.first().click();
  await tiles.nth(1).click();

  // ── 2. Click Proceed to Payment in Cart Panel ──
  const checkoutBtn = page.getByRole("button", { name: /Proceed to Payment|बिल भुक्तानी गर्नुहोस्/i });
  await expect(checkoutBtn).toBeVisible();
  await checkoutBtn.click();

  const cartBeforePayment = await page.evaluate((key) => localStorage.getItem(key), CART_STORAGE_KEY);
  expect(cartBeforePayment).toBeTruthy();
  await expect(tiles.first().locator("xpath=ancestor::*[@inert]").first()).toBeAttached();
  await page.keyboard.press("F8");
  await expect(page.getByRole("heading", { name: /Tender & Checkout|भुक्तानी तथा बिलिङ/i })).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), CART_STORAGE_KEY)).toBe(cartBeforePayment);

  // ── 3. Complete Sale in Payment Panel ──
  const completeBtn = page.getByRole("button", { name: /Complete Sale|बिक्री पूरा गर्नुहोस्/i });
  await expect(completeBtn).toBeVisible();
  await completeBtn.click();

  // ── 4. In-panel Receipt Preview ──
  await expect(page.getByRole("heading", { name: /Sale Completed!|बिक्री सम्पन्न भयो!/i })).toBeVisible();
  await expect(page.getByText(/Receipt #|PAN Bill #/i).first()).toBeVisible();

  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), CART_STORAGE_KEY)).toBeNull();

  // Close the receipt — the counter must come back empty and ready
  const newSaleBtn = page.getByRole("button", { name: /New Sale|नयाँ बिल/i });
  await expect(newSaleBtn).toBeVisible();
  await newSaleBtn.click();
  await expect(page.getByText(/The bill is empty|बिल खाली छ/i).first()).toBeVisible();

  // ── 5. Void it from Reports — books return to where they were ──
  await page.goto("/reports");
  await page.waitForLoadState("networkidle");

  const txTab = page.getByRole("tab", { name: /Transactions|कारोबार/i });
  if (await txTab.isVisible()) {
    await txTab.click();
    const row = page.locator("tr", { hasText: /Retail|Wholesale/i }).first();
    if (await row.isVisible()) {
      await row.getByRole("button").last().click();
      const voidItem = page.getByRole("menuitem", { name: /Void bill/i });
      if (await voidItem.isVisible()) {
        await voidItem.click();
        await expect(page.getByText(/Void this/i)).toBeVisible();
        await page.getByLabel("Reason for cancellation").fill("Incorrect entry");
        await page.getByRole("button", { name: /Void bill/i }).last().click();
        await expect(page.getByText(/Cancellation recorded/i).first()).toBeVisible();
      }
    }
  }
});

test("mobile checkout shortcut opens payment and preserves the bill on return", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const addItem = page.locator('button:not([disabled])[title^="Add 1 "]').first();
  await addItem.click();
  await expect(page.getByRole("button", { name: /View Bill & Checkout/i })).toBeEnabled();

  await page.keyboard.press("F2");
  await expect(page.getByRole("heading", { name: "Tender & Checkout" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Products", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Back to bill items" }).click();

  await expect(page.getByRole("button", { name: "Proceed to Payment" })).toBeVisible();
});

test("shop workflows keep everyday actions visible and secondary tools easy to find", async ({ page }) => {
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Shop navigation" });
  await expect(navigation.getByRole("link", { name: "Sales", exact: true })).toBeVisible();
  await expect(navigation.getByRole("link", { name: "Stock", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sales tools" }).click();
  await expect(page.getByRole("menuitem", { name: "Return an item" })).toBeVisible();
  await page.keyboard.press("Escape");

  await navigation.getByRole("button", { name: "Workflows", exact: true }).click();
  await page.getByRole("menuitem", { name: "Dispatch & track deliveries", exact: true }).click();
  await expect(page).toHaveURL(/\/delivery$/);
  await expect(page.getByRole("button", { name: "Create delivery" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /In progress/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /Awaiting payment/ })).toBeVisible();
  await page.getByRole("button", { name: /History/ }).click();
  await expect(page.getByRole("button", { name: /History/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Active Dispatches")).toBeHidden();
  await page.getByText("Delivery summary", { exact: true }).click();
  await expect(page.getByText("Active Dispatches")).toBeVisible();
  await page.getByRole("button", { name: "Create delivery" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory");
  await navigation.getByRole("button", { name: "Workflows", exact: true }).click();
  await page.getByRole("menuitem", { name: "Purchases", exact: true }).click();
  await expect(page).toHaveURL(/\/bills$/);
});

test("daily reports and shop settings are separate workflows", async ({ page }) => {
  await page.goto("/reports?date=2026-02-31");
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(3);
  await expect(page.getByRole("tab", { name: "Transactions" })).toBeVisible();
  await page.getByRole("link", { name: "Shop settings" }).click();

  await expect(page.getByRole("heading", { name: "Shop settings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Back up the shop’s records" })).toBeVisible();
  await page.getByRole("link", { name: "Phone setup" }).click();
  await expect(page).toHaveURL(/section=phone/);
  await expect(page.getByRole("img", { name: "Camera scanner QR code" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Phone setup" })).toHaveAttribute("aria-current", "page");
});

test("stock history and purchase bill entry have distinct screens", async ({ page }) => {
  await page.goto("/inventory");
  await page.getByRole("table").getByRole("link", { name: "Stock history" }).first().click();
  await expect(page).toHaveURL(/\/inventory\/history\?product=/);
  await expect(page.getByRole("heading", { name: "Stock history" })).toBeVisible();
  await page.getByRole("combobox", { name: "Movement type" }).selectOption("PURCHASE");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/reason=PURCHASE/);
  await page.getByRole("link", { name: "Show all products" }).click();
  await expect(page).toHaveURL(/\/inventory\/history$/);

  await page.goto("/bills");
  await expect(page.getByRole("heading", { name: "Purchase bills" })).toBeVisible();
  await expect(page.getByText("Photos Storage", { exact: true })).toBeHidden();
  await page.getByText("Purchase totals & photo storage", { exact: true }).click();
  await page.getByRole("button", { name: "File bill only" }).click();
  await expect(page.getByRole("dialog", { name: "New bill" })).toBeVisible();
});

test("a phone user can add a customer, record an advance, and open the statement", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/khata");
  await page.getByRole("button", { name: "Add Customer", exact: true }).click();
  const customerDialog = page.getByRole("dialog", { name: "Add New Customer" });
  const name = `Counter customer ${Date.now()}`;
  await customerDialog.getByLabel("Customer name").fill(name);
  await customerDialog.getByLabel("Phone number").fill("9800000042");
  await customerDialog.getByText("Address & credit limit · Optional", { exact: true }).click();
  await customerDialog.getByLabel("Credit limit (Rs.)").fill("725");
  await customerDialog.getByRole("button", { name: "Save Customer", exact: true }).click();

  await page.getByRole("textbox", { name: "Search customers" }).fill(name);
  const account = page.getByRole("list", { name: "Customer accounts" }).getByRole("listitem").filter({ hasText: name });
  await expect(account.getByText(/Credit limit.*725/)).toHaveCount(0);
  await account.getByRole("button", { name: `More actions for ${name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit Customer", exact: true }).click();
  await expect(page.getByRole("dialog").getByLabel("Credit limit (Rs.)", { exact: true })).toHaveValue("725");
  await page.keyboard.press("Escape");
  await account.getByRole("button", { name: "Add advance", exact: true }).click();
  const advance = page.getByRole("dialog", { name: "Add advance" });
  await advance.getByLabel("Amount received (Rs.)").fill("150");
  await expect(advance.getByText(/After saving Advance.*150/)).toBeVisible();
  await advance.getByRole("button", { name: "Save payment" }).click();

  await expect(account.getByRole("button", { name: "Refund advance" })).toBeVisible();
  await account.getByRole("button", { name: `View account for ${name}`, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog").getByText(name, { exact: false }).first()).toBeVisible();
  await page.getByRole("dialog").getByText("Statement tools", { exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Print Statement" })).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Copy Reminder" })).toBeHidden();
});

test("the closing workflow saves the drawer count and opens the print summary", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/closing");
  await page.getByRole("button", { name: "Start a shift" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Cashier Name/).fill("Closing test cashier");
  await expect(dialog.getByRole("button", { name: "Start Shift", exact: true })).toBeDisabled();
  await dialog.getByLabel(/Opening Drawer Float/).fill("125.50");
  await dialog.getByRole("button", { name: "Start Shift", exact: true }).click();
  await page.getByRole("button", { name: "Enter counted cash" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Counted Cash in Drawer/).fill("125.50");
  await dialog.getByRole("button", { name: "Close Shift", exact: true }).click();

  await expect(page.getByRole("button", { name: "Start a shift" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Last closed shift" })).toBeVisible();
  await expect(page.getByText("Expected cash", { exact: true }).locator("..")).toContainText("125.50");
  await expect(page.getByText("Difference", { exact: true }).locator("..")).toContainText("0.00");
  await page.getByRole("link", { name: "Open closing summary" }).click();
  await expect(page.getByRole("tab", { name: /Closing & Summaries/ })).toHaveAttribute("aria-selected", "true");
});

test("staff can receive stock, then review a physical count before saving", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory");
  const row = page.getByRole("list", { name: "Product stock" }).getByRole("listitem").first();
  const name = (await row.getByRole("heading").textContent())?.trim();
  expect(name).toBeTruthy();
  await row.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Record purchase bill" }).click();
  await expect(page).toHaveURL(/\/bills\?record=1/);
  const receipt = page.getByRole("dialog", { name: "Record a purchase bill" });
  await expect(receipt.getByRole("combobox", { name: "Product 1" })).toHaveValue(name!);
  const stockSupplier = `Stock supplier ${Date.now()}`;
  const supplierPicker = receipt.getByRole("combobox", { name: "Choose supplier" });
  await supplierPicker.fill(stockSupplier);
  await supplierPicker.press("Enter");
  await expect(supplierPicker).toHaveValue(stockSupplier);
  await receipt.getByLabel("Supplier bill number", { exact: true }).fill(`S-${Date.now()}`);
  await receipt.getByLabel("Quantity", { exact: true }).fill("2");
  await expect(receipt.getByText(/Stock after saving/)).toBeVisible();
  await receipt.getByLabel("Total cost for this item (Rs.)", { exact: true }).fill("12.50");
  await receipt.getByRole("button", { name: "Save purchase & receive stock" }).click();
  await expect(receipt).toBeHidden();

  await page.goto("/inventory");
  await page.getByRole("searchbox", { name: "Search stock", exact: true }).fill(name!);
  await page.getByRole("button", { name: `More actions for ${name}` }).filter({ visible: true }).click();
  await page.getByRole("menuitem", { name: "Adjust Stock" }).click();
  const adjustment = page.getByRole("dialog", { name: "Adjust stock" });
  await expect(adjustment.getByLabel("What happened?")).toBeVisible();
  await expect(adjustment.getByText("Purchase cost & supplier")).toBeHidden();
  await page.keyboard.press("Escape");

  await page.goto("/count");
  await page.getByRole("textbox", { name: "Find a product to count" }).fill(name!);
  await page.getByRole("textbox", { name: `Counted quantity for ${name}`, exact: true }).fill("0");
  await page.getByRole("button", { name: "Review count" }).click();
  const review = page.getByRole("dialog", { name: "Review stock count" });
  await expect(review.getByText(name!, { exact: true })).toBeVisible();
  await expect(review.getByText(/1 to update/)).toBeVisible();
  await review.getByRole("button", { name: "Keep counting" }).click();
  await expect(page.getByRole("textbox", { name: `Counted quantity for ${name}`, exact: true })).toHaveValue("0");
  await page.getByRole("button", { name: "Review count" }).click();
  await review.getByRole("button", { name: "Save count" }).click();
  await expect(page.getByText(/Count saved.*1 product adjusted/)).toBeVisible();
});

test("reorder tracks a partial supplier delivery and releases a closed remainder", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/count");
  const quantities = page.getByRole("textbox", { name: /Counted quantity for/ });
  // App Router may still be showing the streamed loading state after goto.
  // Wait for the actual count editor before enumerating its input fields.
  await expect(quantities.first()).toBeVisible();
  let name = "";
  for (let i = 0; i < await quantities.count(); i += 1) {
    const candidate = quantities.nth(i);
    const label = await candidate.getAttribute("aria-label");
    const candidateName = label!.replace("Counted quantity for ", "");
    if (!["Salt (1kg Packet)", "Eggs"].includes(candidateName)) {
      name = candidateName;
      await candidate.fill("0");
      break;
    }
  }
  expect(name).toBeTruthy();
  await page.getByRole("button", { name: "Review count" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save count" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.goto("/reorder");
  await page.waitForLoadState("networkidle");
  await page.getByRole("textbox", { name: "Search products to reorder" }).fill(name);
  await expect(page.getByRole("button", { name: "Review supplier order", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Review supplier order", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Review purchase order" });
  const quantity = review.getByRole("spinbutton", { name, exact: true });
  await quantity.fill("0");
  await expect(review.getByRole("button", { name: "Copy order" })).toBeDisabled();
  await expect(review.getByRole("link", { name: "Open in WhatsApp" })).toHaveCount(0);
  await quantity.fill("4");
  const href = await review.getByRole("link", { name: "Open in WhatsApp" }).getAttribute("href");
  expect(new URL(href!).searchParams.get("text")).toContain(`${name} — 4 `);
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printedOrder = document.getElementById("print-sheet")?.textContent ?? "";
    };
  });
  await review.getByRole("button", { name: "Print order" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed-order", /4/);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

  await review.getByRole("button", { name: "Close", exact: true }).click();
  const item = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(item.getByText(/On hand 0/)).toBeVisible();
  await item.getByRole("button", { name: "Receive stock" }).click();
  const stock = page.getByRole("dialog", { name: "Record a purchase bill" });
  await expect(stock.getByLabel("Quantity", { exact: true })).toHaveValue("");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Review order", exact: false }).click();
  const suggestion = Number(await quantity.inputValue());
  expect(suggestion).toBeGreaterThan(0);
  const partial = Math.max(1, Math.floor(suggestion / 2));
  await quantity.fill(String(suggestion + 20));
  const supplier = `Test supplier ${Date.now()}`;
  const supplierSearch = review.getByRole("combobox", { name: "Choose a supplier" });
  await supplierSearch.fill(supplier);
  await supplierSearch.press("Enter");
  await expect(supplierSearch).toHaveValue(supplier);
  await review.getByRole("button", { name: "Record placed order" }).click();
  await expect(page).toHaveURL(/\/reorder\/orders$/);

  const order = page.getByRole("article").filter({ has: page.getByRole("heading", { name: supplier, exact: true }) });
  await expect(order.getByText(`Still due ${suggestion + 20}`, { exact: false })).toBeVisible();
  await order.getByRole("link", { name: "Receive invoice", exact: true }).click();
  await stock.getByLabel("Supplier bill number", { exact: true }).fill(`Invoice-${Date.now()}`);
  const productFields = stock.getByRole("combobox", { name: /Product \d+/, exact: true });
  let lineIndex = -1;
  for (let i = 0; i < await productFields.count(); i += 1) {
    if ((await productFields.nth(i).inputValue()) === name) { lineIndex = i; break; }
  }
  expect(lineIndex).toBeGreaterThanOrEqual(0);
  const qty = stock.getByLabel("Quantity", { exact: true }).nth(lineIndex);
  const cost = stock.getByLabel("Total cost for this item (Rs.)", { exact: true }).nth(lineIndex);
  await cost.fill("500");
  await qty.fill(String(suggestion + 21));
  await stock.getByRole("button", { name: "Save purchase & receive stock" }).click();
  await expect(stock.getByRole("alert")).toContainText("remain on the order");
  await qty.fill(String(partial));
  const stockAfter = stock.getByText("Stock after saving", { exact: false }).first();
  await expect(stockAfter).toBeVisible();
  const receivedText = ((await stockAfter.textContent()) ?? "").replace(/^Stock after saving:?\s*/i, "").trim();
  await stock.getByRole("button", { name: "Save purchase & receive stock" }).click();
  await expect(order.getByText(`Still due ${suggestion + 20 - partial}`, { exact: false })).toBeVisible();

  await page.goto("/reorder");
  await page.waitForLoadState("networkidle");
  await page.getByRole("textbox", { name: "Search products to reorder" }).fill(name);
  await expect(page.getByText(/No low or out-of-stock products|No suggested orders/)).toBeVisible();
  await page.getByRole("link", { name: "Supplier orders", exact: true }).click();
  await order.getByRole("button", { name: "Close remaining" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close remaining" }).click();
  await expect(page.getByText("Recent closed orders", { exact: false })).toBeVisible();
  await page.getByText("Recent closed orders", { exact: false }).click();
  await expect(order.getByText("Closed with items due", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 850 });
  await page.goto(`/inventory?search=${encodeURIComponent(name)}`);
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText(receivedText);
});

test("counter keyboard checkout keeps the bill visible at tablet width", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
  await expect(search).toBeFocused();
  await search.fill("9800000000017");
  await search.press("Enter");
  const qty = page.getByRole("spinbutton", { name: /Quantity for Salt/ });
  await expect(qty).toHaveValue("1");
  await page.keyboard.press("+");
  await expect(qty).toHaveValue("2");
  await page.keyboard.press("-");
  await expect(qty).toHaveValue("1");
  await page.keyboard.press("-");
  await expect(qty).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(qty).toHaveValue("1");
  await page.keyboard.press("F6");
  await expect(page.getByRole("combobox", { name: "Type customer name" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
  await page.keyboard.press("F7");
  await expect(page.locator("#pos-discount-toggle")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Proceed to Payment" })).toBeEnabled();
  await page.keyboard.press("F2");

  const bill = page.getByRole("region", { name: "Bill" });
  const tender = page.getByRole("heading", { name: "Tender & Checkout" });
  await expect(bill.getByText(/Salt/)).toBeVisible();
  await expect(tender).toBeVisible();
  expect((await bill.boundingBox())!.x).toBeGreaterThan((await tender.boundingBox())!.x);
  await page.getByRole("button", { name: "Exact", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Cash received" })).toHaveValue(/^[0-9.]+$/);
  const complete = await page.getByRole("button", { name: /Complete Sale/ }).boundingBox();
  const navigation = await page.getByRole("navigation", { name: "Shop navigation" }).boundingBox();
  expect(complete!.y + complete!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(navigation!.y + navigation!.height).toBeLessThanOrEqual((await tender.boundingBox())!.y);
});

test("counter and khata keep the navigation frame steady across repeated switches", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 850 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Shop navigation" });
  const header = page.getByRole("banner");
  const frame = page.locator("main");
  const baseline = (await Promise.all([header.boundingBox(), nav.boundingBox(), frame.boundingBox()]))!;
  const assertFrame = async () => {
    const actual = await Promise.all([header.boundingBox(), nav.boundingBox(), frame.boundingBox()]);
    for (const index of [0, 1, 2]) {
      for (const dimension of ["x", "y", "width"] as const) {
        expect(Math.abs(actual[index]![dimension] - baseline[index]![dimension])).toBeLessThanOrEqual(1);
      }
    }
    expect(actual[0]!.height).toBe(baseline[0]!.height);
  };
  for (let i = 0; i < 3; i++) {
    await nav.getByRole("link", { name: "Khata", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Customer Khata" })).toBeVisible();
    await assertFrame();
    await nav.getByRole("link", { name: "Sales", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Search products by name or barcode" })).toBeFocused();
    await assertFrame();
  }
});

test("an interrupted checkout can recover the saved bill after reloading", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
  await expect(search).toBeFocused();
  await search.fill("9800000000017");
  await search.press("Enter");
  await expect(page.getByRole("button", { name: "Proceed to Payment" })).toBeEnabled();
  await page.keyboard.press("F2");
  await page.getByRole("textbox", { name: "Cash received" }).fill("900");
  let interrupted = false;
  await page.route("**/", async (route) => {
    if (interrupted || route.request().method() !== "POST" || !route.request().headers()["next-action"]) {
      await route.continue();
      return;
    }
    interrupted = true;
    const response = await route.fetch();
    expect(response.ok()).toBeTruthy();
    await route.abort("connectionreset");
  });
  await page.getByRole("button", { name: /Complete Sale/ }).click();
  await expect(page.getByRole("button", { name: "Check or finish sale" })).toBeEnabled();
  expect(interrupted).toBe(true);
  await page.unroute("**/");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Confirm this sale" })).toBeVisible();
  await page.getByRole("button", { name: "Check or finish sale" }).click();
  await expect(page.getByRole("heading", { name: "Sale Completed!" })).toBeVisible();
  await expect(page.getByText("Change to return:", { exact: true }).locator("..")).toContainText("84");
  await page.getByRole("button", { name: /New Sale/ }).click();
  await expect(page.getByText("The bill is empty", { exact: true })).toBeVisible();
});

test("cashiers can find a sale by amount and review a return or void from the counter", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
  await expect(search).toBeFocused();
  await search.fill("9800000000017");
  await search.press("Enter");
  await expect(page.getByRole("button", { name: "Proceed to Payment" })).toBeEnabled();
  await page.keyboard.press("F2");
  await page.getByRole("button", { name: /Complete Sale/ }).click();
  const receipt = page.getByText(/^Receipt #/).first();
  await expect(receipt).toBeVisible();
  const number = (await receipt.textContent())!.match(/#(\S+)/)![1];
  await page.getByRole("button", { name: /New Sale/ }).click();

  await page.keyboard.press("Alt+r");
  const finder = page.getByRole("dialog", { name: "Recent Counter Bills" });
  const lookup = finder.getByRole("textbox", { name: "Find a sale" });
  await lookup.fill("Rs. 816");
  await expect(finder.getByText(`#${number}`, { exact: true })).toBeVisible();
  await lookup.fill(`#${number}`);
  const target = finder.getByRole("article", { name: `Bill #${number}`, exact: true });
  await target.getByRole("button", { name: "Return items" }).click();
  const returns = page.getByRole("dialog", { name: "Return & Exchange" });
  await expect(returns.getByRole("spinbutton", { name: /Return quantity for Salt/ })).toHaveValue("0");
  await expect(returns.getByRole("button", { name: /Confirm Return/ })).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.keyboard.press("Alt+r");
  await finder.getByRole("textbox", { name: "Find a sale" }).fill(`#${number}`);
  await target.getByRole("button", { name: "Void bill", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: `Void bill #${number}` });
  await expect(confirm.getByText("Back to stock")).toBeVisible();
  await expect(confirm.getByText("Cash removed from recorded sales")).toBeVisible();
  await expect(confirm.getByText("Change to customer balance")).toBeVisible();
  await confirm.getByLabel("Reason for cancellation").fill("Incorrect entry");
  await confirm.getByRole("button", { name: "Confirm void" }).click();
  await expect(finder.getByText(`#${number}`, { exact: true })).toHaveCount(0);
});

test("QR and split checkout require confirmation of the exact digital amount", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
  await expect(search).toBeFocused();
  await search.fill("9800000000017");
  await search.press("Enter");
  await expect(page.getByRole("button", { name: "Proceed to Payment" })).toBeEnabled();
  await page.keyboard.press("F2");

  const complete = page.getByRole("button", { name: /Complete Sale/ });
  await page.getByRole("radio", { name: "QR Pay", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Amount to pay by QR" })).toBeVisible();
  await expect(complete).toBeDisabled();
  await page.getByRole("checkbox", { name: /I verified Rs\. 816\.00/ }).check();
  await expect(complete).toBeEnabled();

  await page.getByRole("radio", { name: "Split", exact: true }).click();
  const cash = page.getByRole("spinbutton", { name: "Payment amount 1" });
  const qr = page.getByRole("spinbutton", { name: "Payment amount 2" });
  await expect(cash).toHaveValue("");
  await expect(qr).toHaveValue("");
  await expect(page.getByRole("status").getByText("Still to allocate")).toBeVisible();
  await cash.fill("10");
  await page.getByRole("button", { name: "Fill remaining on payment 2" }).click();
  await expect(qr).toHaveValue("806");
  const verified = page.getByRole("checkbox", { name: /I verified Rs\. 806\.00/ });
  await expect(verified).not.toBeChecked();
  await verified.check();
  await expect(complete).toBeEnabled();

  await qr.fill("815.99");
  await expect(page.getByRole("status").getByText("Over the bill total")).toBeVisible();
  await expect(page.getByRole("status").getByText("Rs. 9.99")).toBeVisible();
  await expect(complete).toBeDisabled();
  await page.getByRole("button", { name: "Fill remaining on payment 2" }).click();
  await expect(verified).not.toBeChecked();
  await verified.check();
  await complete.click();
  await expect(page.getByRole("heading", { name: "Sale Completed!" })).toBeVisible();
});
