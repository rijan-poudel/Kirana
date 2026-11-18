import { expect, test } from "@playwright/test";
import { CART_STORAGE_KEY, PINNED_CUSTOMER_STORAGE_KEY } from "../lib/constants";

test.use({ serviceWorkers: "block" });

for (const cart of ["[]", "{damaged draft", "[null,{},false]"]) {
  test(`customer context survives startup and refresh with draft ${cart}`, async ({ page }) => {
    await page.addInitScript(({ cartKey, customerKey, cart }) => {
      if (sessionStorage.getItem("cart-recovery-fixture")) return;
      sessionStorage.setItem("cart-recovery-fixture", "1");
      localStorage.setItem(cartKey, cart);
      localStorage.setItem(customerKey, "saved-customer-context");
    }, { cartKey: CART_STORAGE_KEY, customerKey: PINNED_CUSTOMER_STORAGE_KEY, cart });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (let visit = 0; visit < 2; visit++) {
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "Record a sale", exact: true })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), PINNED_CUSTOMER_STORAGE_KEY))
        .toBe("saved-customer-context");
      if (visit === 0 && cart !== "[]") {
        await expect(page.getByText("Check the restored bill / बिल जाँच्नुहोस्", { exact: true })).toBeVisible();
        expect(await page.evaluate((key) => localStorage.getItem(`${key}-damaged`), CART_STORAGE_KEY)).toBe(cart);
      }
    }
    expect(errors).toEqual([]);
  });
}
