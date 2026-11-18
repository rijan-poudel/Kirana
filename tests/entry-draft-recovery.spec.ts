import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("unavailable form draft storage warns while keeping entered product details", async ({ page }) => {
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  const name = page.getByLabel("Product Name *", { exact: true });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "kirana:draft:product:new") throw new DOMException("Storage full", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await name.fill("Keep these product details");
  await expect(name).toHaveValue("Keep these product details");
  await expect(page.getByText("Draft storage unavailable / मस्यौदा सुरक्षित गर्न सकिएन", { exact: true })).toBeVisible();
});
