import axe from "axe-core";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("stock overview finds products that need selling packs and preserves search focus", async ({ page }) => {
  await page.goto("/inventory");
  const overview = page.getByRole("region", { name: "Stock overview", exact: true });
  await overview.getByRole("button", { name: /^Needs selling pack/ }).click();
  await expect(overview.getByRole("button", { name: /^Needs selling pack/ })).toHaveAttribute("aria-pressed", "true");
  const catalog = page.getByRole("table", { name: "Kirana Product Catalog and Stock", exact: true });
  await expect(catalog).toContainText("Candle");
  await expect(catalog.getByRole("row").filter({ hasText: "Eggs" })).toHaveCount(0);
  const search = page.getByRole("searchbox", { name: "Search stock", exact: true });
  await search.fill("Candle");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(overview.getByRole("button", { name: /^Needs selling pack/ })).toHaveAttribute("aria-pressed", "true");
});

test("phone stock keeps products in view and reveals additional filters on demand", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/inventory");
  const stock = page.getByRole("list", { name: "Product stock", exact: true });
  await expect(stock.getByRole("heading", { name: "Eggs", exact: true })).toBeInViewport();
  const more = page.getByRole("button", { name: "Category & supplier", exact: true });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("combobox", { name: "Supplier", exact: true })).toBeHidden();
  await more.click();
  await expect(page.getByRole("combobox", { name: "Supplier", exact: true })).toBeVisible();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await more.click();
  await expect(stock).toContainText("Cost / Dozen");
  await page.screenshot({ path: testInfo.outputPath("stock-compact-phone.png"), animations: "disabled" });
  const tools = page.getByRole("button", { name: "Stock summary & tools", exact: true });
  await tools.click();
  const overview = page.getByRole("region", { name: "Stock overview", exact: true });
  await overview.getByRole("button", { name: /^Needs selling pack/ }).click();
  await expect(tools).toHaveAttribute("aria-expanded", "false");
  await expect(stock).toContainText("Candle");
  await expect(stock).not.toContainText("Eggs");
});

test("customer overview distinguishes money owed from advances", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_CUSTOMERS !== "1", "Requires customer fixtures.");
  await page.goto("/khata");
  const overview = page.getByRole("region", { name: "Customer balance overview", exact: true });
  const accounts = page.getByRole("list", { name: "Customer accounts", exact: true });
  await overview.getByRole("button", { name: /^Customers owe you/ }).click();
  await expect(accounts).toContainText("Fixture customer 000");
  await expect(accounts).not.toContainText("Fixture customer 001");
  await overview.getByRole("button", { name: /^Customer advances/ }).click();
  await expect(accounts).toContainText("Fixture customer 001");
  await expect(accounts).not.toContainText("Fixture customer 000");
  await overview.getByRole("button", { name: /^All customers/ }).click();
  await expect(page.getByRole("textbox", { name: "Search customers", exact: true })).toBeFocused();
});

test("supplier advances stay distinct from settled accounts after a payment", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_BROAD !== "1", "Requires supplier fixtures.");
  await page.goto("/suppliers");
  const search = page.getByRole("textbox", { name: "Search suppliers", exact: true });
  await search.fill("Review supplier 004");
  await page.getByRole("button", { name: "Pay", exact: true }).click();
  const payment = page.getByRole("dialog", { name: "Record payment — Review supplier 004", exact: true });
  await payment.getByLabel("Amount paid (Rs.)", { exact: true }).fill("20");
  await payment.getByRole("button", { name: "Record payment", exact: true }).click();
  await expect(payment).toBeHidden();
  const overview = page.getByRole("region", { name: "Supplier balance overview", exact: true });
  await overview.getByRole("button", { name: /^Paid in advance/ }).click();
  const accounts = page.getByRole("list", { name: "Supplier accounts", exact: true });
  await expect(accounts).toContainText("Review supplier 004");
  await expect(accounts).toContainText("Advance");
  await expect(overview.getByRole("button", { name: /^Paid in advance/ })).toContainText("Rs. 10.00");
  await overview.getByRole("button", { name: /^Settled accounts/ }).click();
  await search.fill("Review supplier 004");
  await expect(page.getByText("No supplier matches your search", { exact: true })).toBeVisible();
  await search.press("Escape");
  await expect(search).toBeFocused();
  await expect(accounts).not.toContainText("Review supplier 004");
});

test("purchase totals cover every matching bill and update with search", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_OPERATIONS !== "1", "Requires purchase fixtures.");
  await page.goto("/bills");
  const overview = page.getByRole("region", { name: "Matching purchase totals", exact: true });
  await expect(overview).toContainText("Rs. 13,560.00");
  await expect(overview).toContainText("120");
  const search = page.getByRole("textbox", { name: "Search bills", exact: true });
  await search.fill("Fixture vendor 099");
  await expect(overview).toContainText("Rs. 113.00");
  await expect(overview).toContainText("Rs. 13.00");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(2);
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(overview).toContainText("Rs. 13,560.00");
  await expect(search).toBeFocused();
});

test("reports find a bill by its formatted amount and preserve hash searches", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_BROAD !== "1", "Requires report fixtures.");
  await page.goto("/reports?date=2026-10-15&tab=transactions");
  const panel = page.getByRole("tabpanel", { name: "Transactions", exact: true });
  const search = panel.getByRole("textbox", { name: "Search transactions", exact: true });
  await search.fill("Rs. 113.00");
  await expect(panel.getByRole("row")).toHaveCount(2);
  await expect(panel).toContainText("RPT-VAT-001");
  await search.fill("#rpt-000");
  await expect(panel.getByRole("row")).toHaveCount(2);
  await expect(panel).toContainText("RPT-000");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
});

for (const width of [320, 1366]) {
  test(`workspaces expose readable information and usable search at ${width}px`, async ({ page }, testInfo) => {
    test.skip(process.env.KIRANA_E2E_BROAD !== "1", "Requires populated supplier/report fixtures.");
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const [route, name, role] of [
      ["/inventory", "Search stock", "searchbox"],
      ["/khata", "Search customers", "textbox"],
      ["/suppliers", "Search suppliers", "textbox"],
      ["/bills", "Search bills", "textbox"],
      ["/delivery", "Search deliveries", "textbox"],
    ] as const) {
      await page.goto(route);
      const search = page.getByRole(role, { name, exact: true });
      await search.fill("no match 67890");
      const clear = page.getByRole("button", { name: route === "/inventory" ? "Clear stock search" : "Clear search", exact: true }).first();
      const bounds = (await clear.boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      await clear.click();
      await expect(search).toHaveValue("");
      await expect(search).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width < 768) expect(await search.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
      await page.screenshot({ path: testInfo.outputPath(`${route.slice(1)}-${width}.png`), animations: "disabled" });
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => {
        const result = await (window as unknown as { axe: typeof axe }).axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } });
        return result.violations.map((item) => ({ id: item.id, targets: item.nodes.map((node) => node.target) }));
      });
      expect(violations).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}
