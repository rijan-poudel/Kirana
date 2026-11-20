import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("a failed held-bill save keeps the active sale available", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add one Dozen of Eggs", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Proceed to Payment/ })).toBeEnabled();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "milan_held_bills") throw new DOMException("Storage full", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await page.keyboard.press("F8");
  await expect(page.getByText("Could not save held bills / थाँती बिल सुरक्षित गर्न सकिएन", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Proceed to Payment/ })).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem("milan_held_bills"))).toBeNull();
  await page.reload(); // Restores normal storage and recovers the active cart.
  await expect(page.getByRole("button", { name: /^Proceed to Payment/ })).toBeEnabled();
  await page.keyboard.press("F8");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("milan_held_bills") ?? "[]").length)).toBe(1);
  await page.reload();
  await page.getByRole("button", { name: /Held bills \(/ }).click();
  await expect(page.getByTitle("Click to restore this bill")).toBeVisible();
  await page.getByTitle("Click to restore this bill").click();
  await expect(page.getByRole("button", { name: /^Proceed to Payment/ })).toBeEnabled();
});

test("damaged held-bill entries do not crash the counter", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("milan_held_bills", "[null,{}]"));
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Record a sale", exact: true })).toBeVisible();
  await expect(page.getByText("Check held bills / थाँती बिल जाँच्नुहोस्", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("milan_held_bills-damaged"))).toBe("[null,{}]");
  expect(errors).toEqual([]);
});
