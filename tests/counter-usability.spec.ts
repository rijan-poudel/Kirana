import { expect, test } from "@playwright/test";
import { CART_STORAGE_KEY } from "../lib/constants";

test.use({ serviceWorkers: "block" });

test("counter waits for bill recovery before accepting product actions", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/_next/static/**/*.js", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto("/", { waitUntil: "commit" });
    const workspace = page.locator("[data-counter-workspace]");
    await expect(workspace).toHaveAttribute("inert", "");
    await expect(workspace).toHaveAttribute("aria-busy", "true");
    const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
    await expect(search).toBeDisabled();
    const customer = page.getByRole("combobox", { name: "Type customer name", exact: true });
    await expect(customer).toBeDisabled();
    const add = page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true });
    await add.focus();
    await expect(add).not.toBeFocused();
    release();
    await expect(workspace).not.toHaveAttribute("inert");
    await expect(workspace).toHaveAttribute("aria-busy", "false");
    await expect(search).toBeEnabled();
    await expect(search).toBeFocused();
    await expect(customer).toBeEnabled();
    await page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }).click();
    await expect(page.getByRole("button", { name: /^Proceed to Payment/ })).toBeEnabled();
    await customer.fill("Startup customer search");
    await expect(customer).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("listbox", { name: "Customers", exact: true })).toBeVisible();
  } finally {
    release();
  }
});

test("rapid additions keep current price details steady while fresh prices are checked", async ({ page }) => {
  await page.goto("/");
  const add = page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true });
  await add.click();
  const payment = page.getByRole("button", { name: /^Proceed to Payment/ });
  await expect(payment).toBeEnabled();
  const bill = page.getByRole("region", { name: "Current bill items", exact: true });
  const details = bill.locator("[data-price-details]");
  await expect(details).toHaveCount(1);
  const row = details.locator("..");
  const before = await row.boundingBox();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/", async (route) => {
    if (route.request().method() === "POST") await gate;
    await route.continue();
  });
  try {
    await add.click();
    await add.click();
    await expect(bill).toHaveAttribute("aria-busy", "true");
    await expect(payment).toBeDisabled();
    await expect(page.getByText("Checking current prices…", { exact: true })).toBeHidden();
    await expect(details).toHaveCount(1);
    expect(Math.abs((await row.boundingBox())!.height - before!.height)).toBeLessThan(1);
  } finally {
    release();
  }
  await expect(payment).toBeEnabled();
  await expect(bill).toHaveAttribute("aria-busy", "false");
});

test("product tiles work with the keyboard and show stock remaining in the bill", async ({ page }) => {
  await page.goto("/");
  const add = page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true });
  const tile = add.locator("..");
  const before = await tile.innerText();
  const stock = Number(before.match(/([\d,.]+) Dozen left/)?.[1].replaceAll(",", ""));
  expect(stock).toBeGreaterThan(0);
  await add.click();
  await expect(tile).toContainText(`${stock - 1} Dozen left`);
  await add.focus();
  await add.press("Enter");
  await expect(tile).toContainText(`${stock - 2} Dozen left`);
  await expect(page.getByRole("button", { name: "Proceed to Payment" })).toBeEnabled();
  const saved = await page.evaluate((key) => localStorage.getItem(key), CART_STORAGE_KEY);
  expect(saved).toBeTruthy();
  await page.reload();
  await expect(page.getByRole("button", { name: "Proceed to Payment" })).toBeEnabled();
  expect(await page.evaluate((key) => localStorage.getItem(key), CART_STORAGE_KEY)).toBe(saved);
});

test("search filters reset in one step and return focus for the next scan", async ({ page }, testInfo) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
  await search.fill("no such product 12345");
  await expect(page.getByText("No products found", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reset filters", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("counter-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("counter-phone.png") });
});

test("selling-unit picker loads on demand and returns to the counter", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Choose a selling unit for Wai Wai Noodles", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Wai Wai Noodles", exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /Carton/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Proceed to Payment" })).toBeEnabled();
});

test("F2 uses the current bill as soon as payment becomes ready", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
  await expect(search).toBeFocused();
  // Reproduce a cashier pressing F2 immediately when price validation finishes,
  // before a later passive effect has a chance to replace a stale listener.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const payment = document.querySelector<HTMLButtonElement>('button[aria-label="Proceed to Payment"]');
      if (payment && !payment.disabled) {
        observer.disconnect();
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "F2", bubbles: true }));
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
  });
  await search.fill("9800000000017");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Tender & Checkout", exact: true })).toBeVisible();
});

test("keyboard help opens from the profile and closes with Escape without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Profile and quick settings", exact: true }).click();
  await page.getByRole("button", { name: /Keyboard shortcuts/i }).click();
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts", exact: true });
  await expect(help).toBeVisible();
  await expect(help).toContainText("1–7");
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  expect(errors).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  for (const width of [390, 1366]) {
    test(`hold notifications leave the counter readable at ${width}px in ${theme} mode`, async ({ page }, testInfo) => {
      await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }).click();
      const search = page.getByRole("textbox", { name: "Search products by name or barcode" });
      await expect(page.getByRole("button", { name: "Proceed to Payment" }).or(page.getByRole("button", { name: /View Bill & Checkout/ }))).toBeEnabled();
      await search.focus();
      await search.press("F8");
      const notification = page.locator('[data-sonner-toast][data-front="true"]');
      await expect(notification).toContainText("Bill put on hold");
      await expect(notification).toContainText("Open it again from Held bills.");
      await expect(search).toBeFocused();
      const toastBox = (await notification.boundingBox())!;
      const safeBottom = width < 1024 ? 844 - 72 : 844;
      expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(safeBottom);
      expect(toastBox.y).toBeGreaterThan(844 / 2);
      expect(toastBox.x).toBeGreaterThanOrEqual(0);
      expect(toastBox.x + toastBox.width).toBeLessThanOrEqual(width);
      const colors = await notification.evaluate((node) => {
        const style = getComputedStyle(node);
        const surface = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim();
        const probe = document.createElement("span");
        probe.style.backgroundColor = surface;
        document.body.append(probe);
        const expected = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return { background: style.backgroundColor, expected };
      });
      expect(colors.background).toBe(colors.expected);
      await page.screenshot({ path: testInfo.outputPath(`hold-${theme}-${width}.png`) });
      await page.getByRole("button", { name: /Held bills \(/ }).click();
      await page.getByTitle("Click to restore this bill", { exact: true }).first().click();
      await expect(notification).toContainText("Restored bill");
      if (width >= 768) {
        const restoredToast = (await notification.boundingBox())!;
        const footer = (await page.locator("[data-cart-footer]").boundingBox())!;
        expect(restoredToast.y + restoredToast.height).toBeLessThanOrEqual(footer.y);
      }
      await expect(page.getByRole("button", { name: "Proceed to Payment" }).or(page.getByRole("button", { name: /View Bill & Checkout/ }))).toBeEnabled();
      await notification.getByRole("button", { name: "Dismiss notification", exact: true }).click();
      await expect(notification).toBeHidden();
    });
  }
}

test("product shelf scrolls without suppressing system scrollbars", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true })).toBeVisible();
  const scroll = page.locator("main div").filter({ has: page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }) });
  const available = await scroll.evaluateAll((nodes) => nodes.filter((node) => {
    const style = getComputedStyle(node);
    return style.overflowY === "auto" && node.clientHeight > 0 && node.scrollHeight > node.clientHeight;
  }).map((node) => ({ hidden: getComputedStyle(node).scrollbarWidth === "none", before: node.scrollTop, after: (node.scrollTop = 100) })));
  expect(available.length).toBeGreaterThan(0);
  expect(available.every((entry) => !entry.hidden && entry.after > entry.before)).toBe(true);
  expect(await page.locator("html").evaluate((node) => getComputedStyle(node).scrollbarWidth)).not.toBe("none");
});

test("quick product entry fits a small phone and focuses invalid fields", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: "Sales tools", exact: true }).click();
  await page.getByRole("menuitem", { name: "Add a new product", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Quick Add Item", exact: true });
  const unit = dialog.getByRole("combobox", { name: "Base unit", exact: true });
  await expect(unit).toHaveAttribute("aria-describedby", "quick-unit-help");
  await expect(dialog).toContainText("Type any stock unit");
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Save & Add to Bill", exact: true }).click();
  await expect(dialog.locator("#quick-name")).toBeFocused();
  await expect(dialog.locator("#quick-name")).toHaveAttribute("aria-invalid", "true");
  await dialog.locator("#quick-name").fill("Phone entry product");
  await dialog.getByRole("button", { name: "Save & Add to Bill", exact: true }).click();
  await expect(dialog.locator("#quick-price")).toBeFocused();
  await expect(dialog.locator("#quick-price")).toHaveAttribute("aria-describedby", "quick-price-error");
});

test("counter explains whole-pack prices on demand", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Choose a selling unit for Wai Wai Noodles", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Wai Wai Noodles", exact: true })).toContainText("Selling prices · per full pack");
});

for (const width of [320, 1366]) {
  test(`split payments stay readable and the total remains visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }).click();
    await page.getByRole("button", { name: /^Proceed to Payment/ }).or(page.getByRole("button", { name: /View Bill & Checkout/ })).click();
    await page.getByRole("radio", { name: "Split", exact: true }).click();
    const first = page.getByRole("group", { name: "Payment 1", exact: true });
    await expect(first.getByRole("combobox", { name: "Payment method 1", exact: true })).toBeVisible();
    await expect(first.getByRole("spinbutton", { name: "Payment amount 1", exact: true })).toBeVisible();
    const amount = page.getByRole("spinbutton", { name: "Payment amount 1", exact: true });
    await amount.fill("-1");
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(first).toContainText("Enter zero or a positive amount.");
    await expect(page.getByRole("button", { name: /Complete Sale/ })).toBeDisabled();
    await amount.fill("0");
    await page.getByRole("button", { name: "Fill remaining on payment 1", exact: true }).click();
    await expect(amount).toHaveAttribute("aria-invalid", "false");
    await expect(page.getByText("Split matches the bill", { exact: true })).toBeVisible();
    for (let index = 0; index < 5; index += 1) await page.getByRole("button", { name: "Add Payment Method", exact: true }).click();
    await page.getByRole("group", { name: "Payment 7", exact: true }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width >= 768) {
      await expect(page.getByText("Total Amount to Pay", { exact: true })).toBeInViewport();
      await expect(page.getByRole("button", { name: /Complete Sale/ })).toBeInViewport();
    }
  });
}

test("recent bills remain steady on refresh and retain results after a failed refresh", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search products by name or barcode", exact: true });
  await search.fill("9800000000017");
  await search.press("Enter");
  await page.getByRole("button", { name: /^Proceed to Payment/ }).click();
  await page.getByRole("button", { name: /Complete Sale/ }).click();
  const receipt = page.getByText(/^Receipt #/).first();
  await expect(receipt).toBeVisible();
  const number = (await receipt.textContent())!.match(/#(\S+)/)![1];
  await page.getByRole("button", { name: /New Sale/ }).click();
  await page.keyboard.press("Alt+r");
  const dialog = page.getByRole("dialog", { name: "Recent Counter Bills", exact: true });
  const lookup = dialog.getByRole("textbox", { name: "Find a sale", exact: true });
  await lookup.fill(`#${number}`);
  const row = dialog.getByRole("article", { name: `Bill #${number}`, exact: true });
  await expect(row).toBeVisible();
  await expect(dialog.getByRole("region", { name: "Recent bill results", exact: true })).toHaveAttribute("aria-busy", "false");
  const before = await row.boundingBox();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/", async (route) => {
    if (route.request().method() === "POST") await gate;
    await route.continue();
  });
  try {
    await dialog.getByRole("button", { name: "Refresh bills", exact: true }).click();
    await expect(dialog.getByRole("status")).toContainText("Refreshing bills");
    await expect(row).toBeVisible();
    expect(Math.abs((await row.boundingBox())!.y - before!.y)).toBeLessThan(2);
    await expect(row.getByRole("button", { name: "Void bill", exact: true })).toBeDisabled();
  } finally { release(); }
  await expect(row.getByRole("button", { name: "Void bill", exact: true })).toBeEnabled();
  await page.unroute("**/");
  await page.route("**/", async (route) => {
    if (route.request().method() === "POST") await route.abort("connectionreset");
    else await route.continue();
  });
  await dialog.getByRole("button", { name: "Refresh bills", exact: true }).click();
  await expect(dialog).toContainText("Showing the last loaded bills");
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: "Reprint", exact: true })).toBeEnabled();
  await expect(row.getByRole("button", { name: "Return items", exact: true })).toBeDisabled();
  await lookup.fill("unmatched search after failure");
  await expect(row).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
});
