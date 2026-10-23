import { test, expect } from "@playwright/test";

test("Check for console errors and horizontal overflow across all actual routes", async ({ page }) => {
  const consoleMessages: Array<{ type: string; text: string; location?: any }> = [];
  const pageErrors: Array<string> = [];
  const failedRequests: Array<{ url: string; status: number }> = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleMessages.push({ type: msg.type(), text: msg.text(), location: msg.location() });
    }
  });

  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedRequests.push({ url: res.url(), status: res.status() });
    }
  });

  const routes = [
    "/",
    "/dashboard",
    "/khata",
    "/inventory",
    "/suppliers",
    "/delivery",
    "/reports",
    "/reorder",
    "/closing",
    "/bills",
    "/count",
  ];

  const viewports = [
    { width: 1366, height: 768, name: "Laptop 1366" },
    { width: 1440, height: 900, name: "Desktop 1440" },
    { width: 1024, height: 768, name: "Tablet 1024" },
    { width: 390, height: 844, name: "Phone 390" },
  ];

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    console.log(`\n=== Testing Viewport: ${vp.name} (${vp.width}x${vp.height}) ===`);

    for (const route of routes) {
      console.log(`Navigating to ${route}...`);
      const response = await page.goto(`http://localhost:3000${route}`, { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBe(200);
      await page.waitForTimeout(500);

      // Check overflow
      const overflow = await page.evaluate(() => {
        const docWidth = document.documentElement.clientWidth;
        const scrollWidth = Math.max(
          document.documentElement.scrollWidth,
          document.body.scrollWidth
        );
        return {
          docWidth,
          scrollWidth,
          hasOverflow: scrollWidth > docWidth + 2,
        };
      });

      console.log(`Route [${route}]: docWidth=${overflow.docWidth}, scrollWidth=${overflow.scrollWidth}, hasOverflow=${overflow.hasOverflow}`);
      expect(overflow.hasOverflow).toBe(false);
    }
  }

  console.log("\n=== CONSOLE ERRORS ===");
  console.log(consoleMessages);

  console.log("\n=== PAGE UNCAUGHT ERRORS ===");
  console.log(pageErrors);

  console.log("\n=== FAILED HTTP REQUESTS ===");
  console.log(failedRequests);

  expect(pageErrors.length).toBe(0);
  expect(failedRequests.length).toBe(0);
});
