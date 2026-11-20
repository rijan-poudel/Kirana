import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function addEggs(page: Page) {
  await page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }).click();
  await expect(page.getByRole("region", { name: "Current bill items", exact: true, includeHidden: true })).toHaveAttribute("aria-busy", "false");
}

for (const width of [320, 820, 1090, 1366]) {
  test(`quiet counter keeps overlays and controls steady at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const search = page.getByRole("textbox", { name: "Search products by name or barcode", exact: true, includeHidden: true });
    await expect(search).toBeVisible();
    const menu = page.getByRole("button", { name: width < 1024 ? "More" : "Workflows", exact: true });
    const beforeMenu = await search.boundingBox();
    await menu.click();
    await expect(page.getByRole(width < 1024 ? "link" : "menuitem", { name: /Purchases|Purchase bills/, exact: true })).toBeVisible();
    expect((await search.boundingBox())!.y).toBeCloseTo(beforeMenu!.y, 0);
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await addEggs(page);
    if (width < 768) await page.getByRole("button", { name: /^Current Bill/ }).click();
    const footer = page.locator('[data-cart-footer]');
    const register = page.getByRole("region", { name: "Current bill items", exact: true });
    const row = register.locator('[data-cart-line]').first();
    await expect(row).not.toContainText("Household");
    await expect(row.getByRole("button", { name: "Enter weight or amount", exact: true })).toHaveCount(0);
    const before = await footer.boundingBox();
    await page.locator('#pos-discount-toggle').click();
    await expect(page.getByText("Apply bill discount:", { exact: true })).toBeVisible();
    expect((await footer.boundingBox())!.y).toBeCloseTo(before!.y, 0);
    await page.keyboard.press("Escape");
    const priceDetails = row.getByRole("button", { name: "Price details for Eggs", exact: true });
    const removeBox = (await row.getByRole("button", { name: "Remove Eggs", exact: true }).boundingBox())!;
    const detailsBox = (await priceDetails.boundingBox())!;
    expect(removeBox.x + removeBox.width).toBeLessThanOrEqual(detailsBox.x);
    await priceDetails.click();
    await expect(page.getByRole("button", { name: "Enter weight or amount", exact: true })).toBeVisible();
    const rate = page.getByRole("spinbutton", { name: "Selling price per Dozen for Eggs", exact: true });
    await rate.fill("200");
    await page.keyboard.press("Escape");
    await expect(register).toHaveAttribute("aria-busy", "false");
    await expect(row).toContainText("Rs. 200.00");
    if (width < 768) await page.getByRole("button", { name: "Products", exact: true }).click();
    const beforeHold = await search.boundingBox();
    await search.focus();
    await page.keyboard.press("F8");
    await expect(page.getByRole("button", { name: /Held bills \(1\)/ })).toBeVisible();
    expect((await search.boundingBox())!.y).toBeCloseTo(beforeHold!.y, 0);
    const profileBox = (await page.getByRole("button", { name: "Profile and quick settings", exact: true }).boundingBox())!;
    expect(profileBox.x + profileBox.width).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: /Held bills \(1\)/ }).click();
    await expect(page.getByText("Held bills", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`clean-counter-${width}.png`), animations: "disabled" });
  });
}

async function mockCamera(page: Page, fallback = false) {
  await page.addInitScript(({ fallback }) => {
    const state = window as unknown as { cameraStarts: number; cameraStops: number };
    state.cameraStarts = 0;
    state.cameraStops = 0;
    if (fallback) {
      delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    } else {
      Object.defineProperty(window, "BarcodeDetector", { configurable: true, value: class {
        static async getSupportedFormats() { return ["ean_13"]; }
        async detect() { return []; }
      } });
    }
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async () => {
      state.cameraStarts++;
      const canvas = document.createElement("canvas");
      canvas.width = 640; canvas.height = 480;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "red"; ctx.fillRect(0, 0, 320, 480);
      ctx.fillStyle = "blue"; ctx.fillRect(320, 0, 320, 480);
      const stream = canvas.captureStream(10);
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        track.stop = () => { state.cameraStops++; stop(); };
        const settings = track.getSettings.bind(track);
        track.getSettings = () => ({ ...settings(), facingMode: "user" });
      }
      return stream;
    } });
  }, { fallback });
}

for (const fallback of [false, true]) {
  test(`camera stays live without mirroring when minimized (${fallback ? "fallback" : "native"})`, async ({ page }) => {
    await mockCamera(page, fallback);
    await page.goto("/");
    await page.getByRole("button", { name: "Scan barcode", exact: true }).click();
    const scanner = page.getByRole("dialog", { name: "Barcode scanner", exact: true });
    await expect(scanner.getByText("Scanning", { exact: true }).first()).toBeVisible();
    const video = scanner.locator("video");
    await expect(video).toHaveCount(1);
    expect(await video.evaluate(node => getComputedStyle(node).transform)).toBe("none");
    await video.evaluate(node => node.setAttribute("data-original-preview", "true"));
    await scanner.getByRole("button", { name: "Minimize scanner", exact: true }).click();
    await expect(scanner.getByRole("button", { name: "Expand scanner", exact: true })).toBeVisible();
    expect((await scanner.boundingBox())!.width).toBeLessThanOrEqual(50);
    expect(await page.evaluate(() => (window as unknown as { cameraStarts: number }).cameraStarts)).toBe(1);
    expect(await page.evaluate(() => (window as unknown as { cameraStops: number }).cameraStops)).toBe(0);
    await scanner.getByRole("button", { name: "Expand scanner", exact: true }).click();
    await expect(video).toHaveAttribute("data-original-preview", "true");
    await expect(scanner.getByText("Scanning", { exact: true }).first()).toBeVisible();
    await scanner.getByRole("button", { name: "Collapse scanner", exact: true }).click();
    await expect(scanner).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => (window as unknown as { cameraStops: number }).cameraStops)).toBeGreaterThan(0);
  });
}

test("camera startup has a deadline and an explicit retry", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "BarcodeDetector", { configurable: true, value: class {} });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: () => new Promise(() => {}) });
  });
  await page.goto("/");
  await page.clock.install();
  await page.getByRole("button", { name: "Scan barcode", exact: true }).click();
  await expect(page.getByText("Starting camera…", { exact: true })).toBeVisible();
  await page.clock.fastForward(16000);
  await expect(page.getByRole("dialog", { name: "Barcode scanner", exact: true }).getByRole("alert")).toContainText("Camera did not respond");
  await expect(page.getByRole("button", { name: "Try camera again", exact: true })).toBeVisible();
});
