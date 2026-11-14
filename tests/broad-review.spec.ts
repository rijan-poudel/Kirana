import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test.skip(process.env.KIRANA_E2E_BROAD !== "1", "Requires the isolated supplier/report fixture.");

test("supplier accounts batch results, search addresses, and recover focus", async ({ page }, testInfo) => {
  await page.goto("/suppliers");
  const accounts = page.getByRole("list", { name: "Supplier accounts", exact: true });
  await expect(accounts.getByRole("listitem")).toHaveCount(60);
  await page.getByRole("button", { name: "Show more suppliers (40 remaining)", exact: true }).click();
  await expect(accounts.getByRole("listitem")).toHaveCount(100);
  const search = page.getByRole("textbox", { name: "Search suppliers", exact: true });
  await search.fill("Depot area 099");
  await expect(accounts.getByRole("listitem")).toHaveCount(1);
  await expect(accounts).toContainText("Review supplier 099");
  await search.fill("unmatched supplier check");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(accounts.getByRole("listitem")).toHaveCount(60);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("suppliers-phone.png") });
});

test("supplier history can retry a failed request and statements wait for current data", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/suppliers");
  let fail = true;
  await page.route("**/suppliers", async (route) => {
    if (route.request().method() === "POST" && fail) { await route.abort("connectionfailed"); }
    else await route.continue();
  });
  await page.getByRole("button", { name: /^Review supplier 000/ }).click();
  const detail = page.getByRole("dialog", { name: "Review supplier 000", exact: true });
  await expect(detail.getByRole("button", { name: "Retry history", exact: true })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Copy Statement", exact: true })).toBeDisabled();
  fail = false;
  await detail.getByRole("button", { name: "Retry history", exact: true }).click();
  await expect(detail.getByRole("button", { name: "Copy Statement", exact: true })).toBeEnabled();
  await expect(detail.getByRole("list", { name: "Supplier history", exact: true })).toContainText("Opening payment");
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("Clipboard blocked")) } }));
  await detail.getByRole("button", { name: "Copy Statement", exact: true }).click();
  await expect(page.getByText("Could not copy the statement. Try again.", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("recording a supplier payment refreshes its open statement", async ({ page }) => {
  await page.goto("/suppliers");
  await page.getByRole("button", { name: /^Review supplier 000/ }).click();
  const detail = page.getByRole("dialog", { name: "Review supplier 000", exact: true });
  await expect(detail.getByRole("button", { name: "Copy Statement", exact: true })).toBeEnabled();
  await detail.getByRole("button", { name: "Record payment", exact: true }).click();
  const payment = page.getByRole("dialog", { name: "Record payment — Review supplier 000", exact: true });
  await payment.getByLabel("Amount paid (Rs.)", { exact: true }).fill("100");
  await payment.getByRole("button", { name: /Record payment|Save payment/ }).click();
  await expect(payment).toBeHidden();
  await expect(detail.getByRole("list", { name: "Supplier history", exact: true })).toContainText("−Rs. 100.00");
  await expect(detail.getByRole("button", { name: "Copy Statement", exact: true })).toBeEnabled();
});

test("reports search the complete day and preview the exact VAT, tenders, and advance", async ({ page }) => {
  await page.goto("/reports?date=2026-10-15&tab=transactions");
  const panel = page.getByRole("tabpanel", { name: "Transactions", exact: true });
  await expect(panel.getByRole("row")).toHaveCount(61);
  await panel.getByRole("button", { name: "Show more transactions (30 remaining)", exact: true }).click();
  await expect(panel.getByRole("row")).toHaveCount(91);
  const search = page.getByRole("textbox", { name: "Search transactions", exact: true });
  await search.fill("#rpt-000");
  await expect(panel.getByRole("row")).toHaveCount(2);
  await search.fill("RPT-VAT-001");
  await panel.getByRole("row").filter({ hasText: "RPT-VAT-001" }).click();
  const receipt = page.getByRole("dialog", { name: "Receipt #RPT-VAT-001", exact: true });
  await expect(receipt.getByText("Operator: Fixture cashier", { exact: true })).toBeVisible();
  await expect(receipt.getByText("TAXABLE (करयोग्य रकम)", { exact: true }).locator("..")).toContainText("Rs. 100.01");
  await expect(receipt.getByText("13% VAT (मू.अ.कर)", { exact: true }).locator("..")).toContainText("Rs. 12.99");
  await expect(receipt.getByText("ADVANCE USED", { exact: true }).locator("..")).toContainText("Rs. 30.00");
  await expect(receipt.getByText("PAID", { exact: true }).locator("..")).toContainText("Rs. 83.00");
  await expect(receipt).toContainText("FONEPAY");
});

test("report date changes keep the selected tab and reject future dates", async ({ page }) => {
  await page.goto("/reports?date=2026-10-15&tab=transactions");
  await page.getByRole("button", { name: "Previous day", exact: true }).click();
  await expect(page).toHaveURL(/date=2026-10-14.*tab=transactions/);
  await expect(page.getByRole("tab", { name: "Transactions", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(page).toHaveURL(/date=2026-10-15/);
  await expect(page.getByRole("button", { name: "Previous day", exact: true })).toBeEnabled();
  await page.goForward();
  await expect(page).toHaveURL(/date=2026-10-14/);
  await page.getByRole("textbox", { name: "Pick a day", exact: true }).or(page.getByLabel("Pick a day", { exact: true })).fill("2099-01-01");
  await expect(page.getByRole("alert").filter({ hasText: "Choose today or an earlier date." })).toBeVisible();
  await expect(page).toHaveURL(/date=2026-10-14/);
});

test("closing explains the cash difference and supplier-order search reaches history", async ({ page }) => {
  await page.goto("/closing");
  await expect(page.getByRole("status").filter({ hasText: "Cash was short by Rs. 25.00." })).toBeVisible();
  await page.goto("/reorder/orders");
  const search = page.getByRole("textbox", { name: "Find a supplier order", exact: true });
  await search.fill("Review supplier 099");
  await expect(page.getByText("Recent closed orders (1)", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Review supplier 099", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(search).toBeFocused();
});

test("settings keeps the current section visible on phones and provides copyable phone links", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings?section=phone");
  const nav = page.getByRole("navigation", { name: "Settings sections", exact: true });
  const current = nav.getByRole("link", { name: "Phone setup", exact: true });
  await expect(current).toHaveAttribute("aria-current", "page");
  const box = await nav.boundingBox();
  expect(box!.height).toBeLessThan(65);
  expect(await current.evaluate((link) => { const a = link.getBoundingClientRect(); const b = link.parentElement!.getBoundingClientRect(); return a.left >= b.left && a.right <= b.right; })).toBe(true);
  await expect(page.getByRole("textbox", { name: "Billing address", exact: true })).toHaveValue(/^http/);
  await expect(page.getByRole("textbox", { name: "Scanner address", exact: true })).toHaveValue(/^https:.*\/scan$/);
  await expect(page.getByRole("button", { name: "Copy billing link", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("phone-setup.png") });
});

for (const width of [390, 1366]) {
  test(`receipts open directly from the keyboard at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/reports?date=2026-10-15&tab=transactions");
    await page.getByRole("textbox", { name: "Search transactions", exact: true }).fill("RPT-VAT-001");
    const receipt = page.getByRole("button", { name: "View receipt #RPT-VAT-001", exact: true });
    await receipt.focus();
    await receipt.press("Enter");
    await expect(page.getByRole("dialog")).toContainText("RPT-VAT-001");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(receipt).toBeFocused();
  });
}

test("sales charts stay steady when reduced motion is requested", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/reports?date=2026-10-15");
  await page.waitForLoadState("networkidle");
  const curve = page.locator(".recharts-area-curve").first();
  await expect(curve).toBeVisible();
  const before = await curve.getAttribute("d");
  expect(before?.length).toBeGreaterThan(20);
  await page.waitForTimeout(250);
  expect(await curve.getAttribute("d")).toBe(before);
});


test("supplier history loads older orders and searches beyond the first page", async ({ page }) => {
  await page.goto("/reorder/orders");
  const history = page.locator("details");
  await history.locator("summary").click();
  await expect(history.getByRole("article")).toHaveCount(20);
  await history.getByRole("button", { name: "Load older orders", exact: true }).click();
  await expect(history.getByRole("article")).toHaveCount(26);
  await expect(history.getByRole("button", { name: "Load older orders", exact: true })).toBeHidden();
  const search = page.getByRole("textbox", { name: "Find a supplier order", exact: true });
  await search.fill("Review supplier 098");
  await expect(history.getByRole("article")).toHaveCount(20);
  await history.getByRole("button", { name: "Load older orders", exact: true }).click();
  await expect(history.getByRole("article")).toHaveCount(25);
  await search.fill("no-such-archived-supplier");
  await expect(history.getByRole("status")).toHaveText("No closed orders match your search.");
  await search.fill("Review supplier 099");
  await expect(history.getByRole("article")).toHaveCount(1);
  await expect(history).toContainText("Review supplier 099");
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(history.getByRole("article")).toHaveCount(20);
});

test("failed archive searches offer retry without presenting old results as matches", async ({ page }) => {
  await page.goto("/reorder/orders");
  let fail = true;
  await page.route("**/reorder/orders", async (route) => {
    if (route.request().method() === "POST" && fail) await route.abort("connectionfailed");
    else await route.continue();
  });
  await page.getByRole("textbox", { name: "Find a supplier order", exact: true }).fill("Review supplier 098");
  const history = page.locator("details");
  await expect(history.getByRole("button", { name: "Retry history", exact: true })).toBeVisible();
  await expect(history.getByRole("article")).toHaveCount(0);
  fail = false;
  await history.getByRole("button", { name: "Retry history", exact: true }).click();
  await expect(history.getByRole("article")).toHaveCount(20);
  await expect(history.getByRole("button", { name: "Retry history", exact: true })).toBeHidden();
});

test("supplier entry keeps its preview and fixed actions on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/suppliers");
  await page.getByRole("button", { name: "Add supplier", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add supplier", exact: true });
  const name = dialog.getByLabel("Name", { exact: true });
  await dialog.getByRole("button", { name: "Save & Add Another", exact: true }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await name.fill("Workspace supplier preview");
  await dialog.getByLabel("Phone", { exact: true }).fill("9800000063");
  const preview = dialog.getByRole("complementary", { name: "Supplier preview", exact: true });
  await expect(preview).toContainText("Workspace supplier preview");
  await expect(preview).toContainText("9800000063");
  await preview.scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("heading", { name: "Add supplier", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Add supplier", exact: true })).toBeInViewport();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});

for (const width of [320, 1440]) {
  test(`supplier payments preview settlement and advance at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/suppliers");
    await page.getByRole("textbox", { name: "Search suppliers", exact: true }).fill("Review supplier 002");
    await page.getByRole("button", { name: "Pay", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Record payment — Review supplier 002", exact: true });
    const amount = dialog.getByLabel("Amount paid (Rs.)", { exact: true });
    const preview = dialog.getByRole("complementary", { name: "Supplier balance preview", exact: true });
    await expect(preview).toContainText("Rs. 10.00 still owed.");
    await amount.fill("25");
    await expect(preview).toContainText("Rs. 15.00 held as advance.");
    await dialog.getByRole("button", { name: /Full owed/ }).click();
    await expect(amount).toBeFocused();
    await expect(amount).toHaveValue("10");
    await expect(preview).toContainText("Fully settled.");
    await amount.fill("");
    await dialog.getByRole("button", { name: "Record payment", exact: true }).click();
    await expect(amount).toBeFocused();
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await preview.scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("button", { name: "Record payment", exact: true })).toBeInViewport();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  });
}
