import axe from "axe-core";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const routes = ["/", "/inventory", "/inventory/history", "/count", "/khata", "/suppliers", "/delivery", "/reports", "/closing", "/settings", "/reorder", "/reorder/orders", "/bills", "/scan"];

for (const width of [320, 820, 1024, 1366]) {
  test(`shop screens and header controls fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const route of routes) {
      await test.step(route, async () => {
        const response = await page.goto(route);
        expect(response?.status()).toBe(200);
        await expect(page.locator("#main-content")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        // Checking only document overflow misses content hidden by overflow-x:clip.
        expect(await page.locator("body > div header").first().locator("a, button").evaluateAll((nodes) => nodes.filter((node) => node.getClientRects().length).every((node) => {
          const rect = node.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth;
        }))).toBe(true);
      });
    }
    expect(errors).toEqual([]);
  });
}

for (const width of [320, 1366]) {
  test(`notifications appear and dismiss without moving the workspace at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    // Other workflows intentionally change stock; feedback geometry does not depend on a particular product.
    await page.locator('button[aria-label^="Add one "]:enabled').first().click();
    const main = page.locator("main");
    const search = page.getByRole("textbox", { name: "Search products by name or barcode", exact: true });
    await search.focus();
    const before = (await main.boundingBox())!;
    await search.press("F8");
    const toast = page.locator('[data-sonner-toast][data-front="true"]');
    await expect(toast).toContainText("Bill put on hold");
    await expect(search).toBeFocused();
    const during = (await main.boundingBox())!;
    expect(during.y).toBeCloseTo(before.y, 0);
    if (width >= 768) expect(during.height).toBeCloseTo(before.height, 0);
    const toastBox = (await toast.boundingBox())!;
    expect(toastBox.y).toBeGreaterThan(844 / 2);
    expect(toastBox.x + toastBox.width).toBeLessThanOrEqual(width);
    expect(await page.locator(".notification-dock").evaluate((node) => getComputedStyle(node).position)).toBe("fixed");
    const nav = page.locator(".mobile-bottom-nav");
    if (width < 1024) expect(toastBox.y + toastBox.height).toBeLessThanOrEqual((await nav.boundingBox())!.y);
    const searchBeforeDismiss = (await search.boundingBox())!;
    await toast.getByRole("button", { name: "Dismiss notification", exact: true }).click();
    await expect(toast).toBeHidden();
    const after = (await search.boundingBox())!;
    expect(after.y).toBeCloseTo(searchBeforeDismiss.y, 0);
  });
}

test("rapid bill entry scrolls the register without moving the search or page", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto("/");
  await expect(page.locator('[data-counter-workspace]')).toHaveAttribute("aria-busy", "false");
  const names = await page.getByRole("button", { name: /^Add one / }).filter({ visible: true }).evaluateAll((nodes) => nodes.filter((node) => !(node as HTMLButtonElement).disabled).map((node) => node.getAttribute("aria-label")!.split(" of ")[1]).slice(0, 10));
  expect(names.length).toBeGreaterThan(5);
  const search = page.getByRole("textbox", { name: "Search products by name or barcode", exact: true });
  const before = (await search.boundingBox())!;
  for (const name of names) {
    await search.fill(name);
    await search.press("Enter");
    await expect(search).toHaveValue("");
  }
  const after = (await search.boundingBox())!;
  expect(after.y).toBeCloseTo(before.y, 0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(search).toBeFocused();
  const register = page.getByRole("region", { name: "Current bill items", exact: true });
  expect(await register.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
});

test("profile actions remain reachable on a short phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 360 });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Profile and quick settings", exact: true });
  await trigger.click();
  const profile = page.locator('[data-slot="popover-content"]');
  const settings = profile.getByRole("link", { name: /Shop settings/ });
  await settings.scrollIntoViewIfNeeded();
  await expect(settings).toBeInViewport();
  const bounds = (await profile.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(360);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("saved Nepali is rendered before JavaScript runs", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL, viewport: { width: 390, height: 844 } });
  await context.addCookies([{ name: "milan-lang", value: "ne", url: baseURL! }]);
  const page = await context.newPage();
  await page.goto("/inventory");
  await expect(page.locator("html")).toHaveAttribute("lang", "ne");
  await expect(page.getByRole("navigation", { name: "पसलको नेभिगेसन", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "स्टक", exact: true })).toBeVisible();
  await context.close();
});


test("every shop screen has readable and accessible controls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of routes) {
    await test.step(route, async () => {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => {
        const result = await (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        });
        return result.violations.map((issue) => ({ id: issue.id, nodes: issue.nodes.map((node) => ({ target: node.target, reason: node.failureSummary })) }));
      });
      expect(violations).toEqual([]);
    });
  }
});

for (const width of [320, 1366]) {
  test(`opening a form keeps the page and dialog steady at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/inventory");
    const header = page.locator("header").first();
    const before = (await header.boundingBox())!;
    await page.getByRole("button", { name: "Add product", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add New Product", exact: true });
    await expect(dialog).toBeVisible();
    const positions = await dialog.evaluate(async (element) => {
      const samples: { x: number; y: number; width: number; height: number }[] = [];
      const start = performance.now();
      while (performance.now() - start < 200) {
        const { x, y, width, height } = element.getBoundingClientRect();
        samples.push({ x, y, width, height });
        await new Promise(requestAnimationFrame);
      }
      return samples;
    });
    for (const position of positions) {
      for (const key of ["x", "y", "width", "height"] as const) expect(position[key]).toBeCloseTo(positions[0][key], 0);
    }
    const after = (await header.boundingBox())!;
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.width).toBeCloseTo(before.width, 0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
}

for (const width of [320, 820, 1366]) {
  test(`selected bill rows keep rounded edges and usable controls at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }).click();
    await page.getByRole("button", { name: "Add one liter of Milk (Fresh)", exact: true }).click();
    if (width < 768) await page.getByRole("button", { name: /^Current Bill/ }).click();
    if (width === 820) {
      const search = page.getByRole("textbox", { name: "Search products by name or barcode", exact: true });
      expect(await search.evaluate((node) => { const style = getComputedStyle(node); return node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight); })).toBeGreaterThanOrEqual(180);
    }
    const register = page.getByRole("region", { name: "Current bill items", exact: true });
    await expect(register).toHaveAttribute("aria-busy", "false");
    const eggs = register.locator('[data-cart-line]').filter({ has: page.getByRole("button", { name: "Eggs", exact: true }) });
    const before = (await eggs.boundingBox())!;
    await eggs.getByRole("button", { name: "Eggs", exact: true }).click();
    await expect(eggs).toHaveAttribute("data-selected");
    const after = (await eggs.boundingBox())!;
    expect(after.width).toBeCloseTo(before.width, 0);
    expect(after.height).toBeCloseTo(before.height, 0);
    const corners = await eggs.evaluate((node) => {
      const style = getComputedStyle(node);
      return [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomLeftRadius, style.borderBottomRightRadius].map(parseFloat);
    });
    expect(corners.every((radius) => radius >= 16)).toBe(true);
    const quantity = eggs.getByRole("spinbutton", { name: "Quantity for Eggs", exact: true });
    await quantity.focus();
    await expect(quantity).toBeFocused();
    await quantity.fill("2");
    await expect(quantity).toHaveValue("2");
    expect(await eggs.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    const panel = register.locator("..");
    expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    const panelBounds = (await panel.boundingBox())!;
    expect(await panel.locator("button, input, select").evaluateAll((nodes, bounds) => nodes.filter((node) => node.getClientRects().length).every((node) => {
      const rect = node.getBoundingClientRect();
      return rect.left >= bounds.x && rect.right <= bounds.x + bounds.width;
    }), panelBounds)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`rounded-bill-${width}.png`), animations: "disabled" });
  });
}
