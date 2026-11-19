import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

for (const width of [320, 390, 820]) {
  test(`phone tabs have clear destinations and touch targets at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/inventory");
    const nav = page.getByRole("navigation", { name: "Shop navigation", exact: true });
    await expect(nav.getByRole("link")).toHaveCount(3);
    await expect(nav.getByRole("button", { name: "More", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Stock", exact: true })).toHaveAttribute("aria-current", "page");
    const targets = await nav.locator(".mobile-nav-item").evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      const icon = node.querySelector("svg")!.getBoundingClientRect();
      return { width: rect.width, height: rect.height, icon: icon.width };
    }));
    expect(targets).toHaveLength(4);
    expect(targets.every((target) => target.width >= 48 && target.height >= 48 && target.icon === 24)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`phone-navigation-${width}.png`), animations: "disabled" });
    await nav.getByRole("link", { name: "Khata", exact: true }).click();
    await expect(page).toHaveURL(/\/khata$/);
    await expect(nav.getByRole("link", { name: "Khata", exact: true })).toHaveAttribute("aria-current", "page");
    await page.getByRole("link", { name: "Phone scanner", exact: true }).click();
    await expect(page).toHaveURL(/\/scan$/);
    await expect(nav.getByRole("button", { name: "More", exact: true })).toHaveAttribute("aria-current", "page");
  });
}

test("More opens a bottom sheet, returns focus, and closes after choosing a destination", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventory");
  const nav = page.getByRole("navigation", { name: "Shop navigation", exact: true });
  const more = nav.getByRole("button", { name: "More", exact: true });
  await more.click();
  let sheet = page.getByRole("dialog", { name: "More", exact: true });
  await expect(sheet.getByRole("link", { name: "Deliveries", exact: true })).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(Math.abs(box.y + box.height - 844)).toBeLessThanOrEqual(1);
  expect(box.width).toBeLessThanOrEqual(390);
  const close = (await sheet.getByRole("button", { name: "Close", exact: true }).boundingBox())!;
  expect(close.width).toBeGreaterThanOrEqual(44);
  expect(close.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: testInfo.outputPath("phone-more-sheet.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(more).toBeFocused();
  await more.click();
  await sheet.getByRole("link", { name: "Reports", exact: true }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(sheet).toBeHidden();
  await expect(more).toHaveAttribute("aria-current", "page");
  await more.click();
  await page.setViewportSize({ width: 1366, height: 844 });
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Shop navigation", exact: true }).getByRole("button", { name: "Workflows", exact: true })).toBeVisible();
});

test("checkout sits above the tabs and typing makes room for the phone keyboard", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }).click();
  const checkout = page.getByRole("button", { name: /View Bill & Checkout/ });
  await expect(checkout).toBeEnabled();
  const nav = page.locator(".mobile-bottom-nav");
  const navBox = (await nav.boundingBox())!;
  const checkoutBox = (await checkout.boundingBox())!;
  expect(checkoutBox.y + checkoutBox.height).toBeLessThanOrEqual(navBox.y - 7);
  await page.screenshot({ path: testInfo.outputPath("phone-counter-checkout.png"), animations: "disabled" });
  const search = page.getByRole("textbox", { name: "Search products by name or barcode", exact: true });
  await search.focus();
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, "height", { configurable: true, get: () => innerHeight - 80 });
    window.visualViewport!.dispatchEvent(new Event("resize"));
  });
  await expect(nav).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, "height", { configurable: true, get: () => innerHeight - 320 });
    window.visualViewport!.dispatchEvent(new Event("resize"));
  });
  await expect(nav).toBeHidden();
  await expect(checkout).toBeHidden();
  await expect(search).toBeFocused();
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, "height", { configurable: true, get: () => innerHeight });
    window.visualViewport!.dispatchEvent(new Event("resize"));
  });
  await expect(nav).toBeVisible();
  await expect(checkout).toBeVisible();
});

test("phone tabs remain readable in Nepali and dark mode on a short screen", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 568, height: 360 });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Profile and quick settings", exact: true }).click();
  await page.getByRole("button", { name: "नेपाली भाषा", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ne");
  await page.keyboard.press("Escape");
  const nav = page.getByRole("navigation", { name: "पसलको नेभिगेसन", exact: true });
  await expect(nav.getByRole("link", { name: "स्टक", exact: true })).toHaveAttribute("aria-current", "page");
  await page.screenshot({ path: testInfo.outputPath("phone-tabs-nepali-dark.png"), animations: "disabled" });
  await nav.getByRole("button", { name: "अरू", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "अरू", exact: true });
  expect((await sheet.boundingBox())!.height).toBeLessThanOrEqual(360 * .85 + 1);
  await sheet.getByRole("link", { name: "सेटिङ", exact: true }).scrollIntoViewIfNeeded();
  await expect(sheet.getByRole("button", { name: "बन्द गर्नुहोस्", exact: true })).toBeInViewport();
  const iconContrasts = await sheet.getByRole("link").evaluateAll((links) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    function luminance(color: string) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const rgb = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
        const srgb = value / 255;
        return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
      });
      return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
    }
    return links.map((link) => {
      const ink = luminance(getComputedStyle(link.querySelector("svg")!).color);
      const background = luminance(getComputedStyle(link).backgroundColor);
      return (Math.max(ink, background) + .05) / (Math.min(ink, background) + .05);
    });
  });
  expect(iconContrasts.every((contrast) => contrast >= 3)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("phone-more-nepali-dark.png"), animations: "disabled" });
  await sheet.getByRole("link", { name: "सेटिङ", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(sheet).toBeHidden();
});
