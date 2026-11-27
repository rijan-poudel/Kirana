import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("the Counter is ready before background navigation warms Stock and Khata", async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_PRODUCTION !== "1", "Next.js route prefetch runs in production builds.");
  const warmed = new Map<string, boolean>();
  await page.route(/\/(inventory|khata)\?_rsc=/, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!warmed.has(path)) {
      warmed.set(path, await page.locator("[data-counter-workspace][aria-busy=false]").count() === 1);
    }
    await route.continue();
  });

  const backgroundStock = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/inventory" && response.request().headers().rsc === "1" && response.ok()
  );
  const backgroundKhata = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/khata" && response.request().headers().rsc === "1" && response.ok()
  );
  await page.goto("/");
  // A streamed prefetch can stay open until navigation. Verify that it is
  // usable by opening Stock with new requests blocked below.
  await Promise.all([backgroundStock, backgroundKhata]);
  expect(warmed.get("/inventory")).toBe(true);
  expect(warmed.get("/khata")).toBe(true);

  // The prefetched response should be enough to open Stock without another request.
  await page.route(/\/inventory(?:\?.*)?$/, (route) => route.abort());
  await page.getByRole("link", { name: "Stock", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Stock & Inventory", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Khata", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Customer Khata", exact: true })).toBeVisible();
});
