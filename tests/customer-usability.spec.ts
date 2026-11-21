import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("Enter selects the highlighted customer rather than a different exact name", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_CUSTOMERS !== "1", "Requires the isolated customer fixture.");
  await page.goto("/");
  const customer = page.getByRole("combobox", { name: "Type customer name", exact: true });
  await customer.fill("Ram");
  await expect(page.getByRole("option", { name: /Ramesh/ })).toHaveAttribute("aria-selected", "true");
  await customer.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  await expect(customer).toHaveAttribute("aria-expanded", "true");
  await customer.press("Enter");
  await expect(customer).toHaveValue("Ramesh");
  await customer.fill("Ram");
  await customer.press("ArrowDown");
  await customer.press("Enter");
  await expect(customer).toHaveValue("Ram");
});

test("Escape cancels new-customer entry without closing checkout", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
  await search.fill("9800000000017");
  await search.press("Enter");
  await page.getByRole("button", { name: "Proceed to Payment" }).click();
  await page.locator("summary").filter({ hasText: "Customer" }).click();
  const customer = page.getByRole("combobox", { name: "Pick a customer", exact: true });
  await customer.fill("Escape customer check");
  await customer.press("Enter");
  await expect(page.getByRole("heading", { name: "New customer", exact: true })).toBeVisible();
  const phone = page.getByRole("textbox", { name: "Mobile Phone", exact: true });
  await expect(phone).toBeFocused();
  await phone.press("Escape");
  await expect(page.getByRole("heading", { name: "New customer", exact: true })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Tender & Checkout", exact: true })).toBeVisible();
  await expect(customer).toBeFocused();
});

test("Khata batches customer accounts and searches beyond the visible batch", async ({ page }, testInfo) => {
  test.skip(process.env.KIRANA_E2E_CUSTOMERS !== "1", "Requires the isolated customer fixture.");
  await page.goto("/khata");
  const accounts = page.getByRole("list", { name: "Customer accounts", exact: true });
  await expect(accounts.getByRole("listitem")).toHaveCount(60);
  await page.getByRole("button", { name: "Show more customers (42 remaining)", exact: true }).click();
  await expect(accounts.getByRole("listitem")).toHaveCount(102);
  const search = page.getByRole("textbox", { name: "Search customers", exact: true });
  await search.fill("Fixture customer 099");
  await expect(accounts.getByRole("listitem")).toHaveCount(1);
  await expect(accounts).toContainText("Fixture customer 099");
  await search.fill("nonexistent customer 777");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(accounts.getByRole("listitem")).toHaveCount(60);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("khata-phone.png") });
});

test("switching to QR immediately updates the Enter shortcut validation", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
  await search.fill("9800000000017");
  await search.press("Enter");
  await page.getByRole("button", { name: "Proceed to Payment" }).click();
  await expect(page.getByRole("heading", { name: "Tender & Checkout", exact: true })).toBeVisible();
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const qr = Array.from(document.querySelectorAll('[role="radio"]')).find((radio) => radio.textContent?.includes("QR Pay"));
      if (qr?.getAttribute("aria-checked") === "true") {
        observer.disconnect();
        // A keyboard shortcut on the checkout canvas, rather than activating
        // the radio's own native Enter behavior.
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      }
    });
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-checked"] });
  });
  await page.getByRole("radio", { name: "QR Pay", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Amount to pay by QR", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Complete Sale/ })).toBeDisabled();
  await expect(page.getByText("Confirm the digital payment before saving the sale.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sale Completed!", exact: true })).toBeHidden();
});

test("customer payment preview stays present and shows the balance after payment", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_CUSTOMERS !== "1", "Requires the isolated customer fixture.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/khata");
  await page.getByRole("textbox", { name: "Search customers", exact: true }).fill("Fixture customer 000");
  await page.getByRole("button", { name: "Record payment", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Record payment", exact: true });
  const preview = dialog.getByRole("complementary", { name: "Account balance preview", exact: true });
  await expect(preview).toContainText("Owes Rs. 100.00");
  const amount = dialog.getByLabel("Amount received (Rs.)", { exact: true });
  await amount.fill("150");
  await expect(preview).toContainText("Advance Rs. 50.00");
  await dialog.getByRole("button", { name: /Use full balance/ }).click();
  await expect(amount).toBeFocused();
  await expect(amount).toHaveValue("100");
  await expect(preview.getByText("Settled", { exact: true })).toBeVisible();
  await amount.fill("");
  await expect(preview).toBeVisible();
  await preview.scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("button", { name: "Save payment", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("heading", { name: "Record payment", exact: true })).toBeInViewport();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});

test("refund entry explains an amount above the available advance", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_CUSTOMERS !== "1", "Requires the isolated customer fixture.");
  await page.goto("/khata");
  await page.getByRole("textbox", { name: "Search customers", exact: true }).fill("Fixture customer 001");
  await page.getByRole("button", { name: "Refund advance", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Refund advance", exact: true });
  const amount = dialog.getByLabel("Amount to refund (Rs.)", { exact: true });
  await amount.fill("75");
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(dialog).toContainText("The available advance is Rs. 50.00.");
  await dialog.getByRole("button", { name: "Confirm refund", exact: true }).click();
  await expect(amount).toBeFocused();
  await amount.fill("25");
  await expect(amount).not.toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByRole("complementary", { name: "Account balance preview", exact: true })).toContainText("Advance Rs. 25.00");
});

test("statement clipboard failures show feedback without uncaught errors", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_CUSTOMERS !== "1", "Requires the isolated customer fixture.");
  const errors: string[] = [];
  page.on("pageerror", (failure) => errors.push(failure.message));
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/khata");
  await page.getByRole("textbox", { name: "Search customers", exact: true }).fill("Fixture customer 000");
  await page.getByRole("button", { name: "View account for Fixture customer 000", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Fixture customer 000", exact: true });
  await dialog.getByText("Statement tools", { exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Copy statement summary", exact: true })).toBeEnabled();
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("Clipboard blocked")) } }));
  await dialog.getByRole("button", { name: "Copy Reminder", exact: true }).click();
  await expect(page.getByText("Could not copy the reminder. Try again.", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Copy statement summary", exact: true }).click();
  await expect(page.getByText("Could not copy the statement. Try again.", { exact: true })).toBeVisible();
  const totals = dialog.getByRole("complementary", { name: "Account totals", exact: true });
  await totals.scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("button", { name: "Print Statement", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Close", exact: true }).first()).toBeInViewport();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("statement copying and printing wait for a successful current history request", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_CUSTOMERS !== "1", "Requires the isolated customer fixture.");
  await page.goto("/khata");
  await page.getByRole("textbox", { name: "Search customers", exact: true }).fill("Fixture customer 000");
  let fail = true;
  await page.route("**/khata", async (route) => {
    if (route.request().method() === "POST" && fail) await route.abort("connectionreset");
    else await route.continue();
  });
  await page.getByRole("button", { name: "View account for Fixture customer 000", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Fixture customer 000", exact: true });
  await dialog.getByText("Statement tools", { exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Copy statement summary", exact: true })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Print Statement", exact: true })).toBeDisabled();
  fail = false;
  await dialog.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Copy statement summary", exact: true })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Print Statement", exact: true })).toBeEnabled();
  await expect(dialog.getByRole("status")).toContainText("Totals cover the full account");
});
