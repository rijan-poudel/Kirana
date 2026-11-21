import { expect, test } from "@playwright/test";

for (const touch of [false, true]) {
  test.describe(touch ? "Touch bill controls" : "Mouse bill controls", () => {
    test.use({ hasTouch: touch, serviceWorkers: "block" });
    for (const width of [320, 768, 827, 1090, 1366]) {
      test(`bill rows remain aligned at ${width}px`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 828 });
        await page.goto("/");
        await page.getByRole("button", { name: "Add one Carton of Parle-G Biscuit", exact: true }).click();
        await page.getByRole("button", { name: "Add one liter of Refined Oil (Rara)", exact: true }).click();
        if (width < 768) await page.getByRole("button", { name: /^Current Bill/ }).click();
        const register = page.getByRole("region", { name: "Current bill items", exact: true });
        await expect(register).toHaveAttribute("aria-busy", "false");
        const rows = register.locator('[data-cart-line]');
        await expect(rows).toHaveCount(2);
        async function checkRows() {
          for (const row of await rows.all()) {
            await row.scrollIntoViewIfNeeded();
            const geometry = await row.evaluate(node => {
              const rect = (selector: string) => node.querySelector(selector)!.getBoundingClientRect();
              const header = rect('[data-line-header]');
              const actions = rect('[data-line-actions]');
              const remove = rect('button[title="Remove item"]');
              const details = rect('[data-price-details] button');
              const quantity = rect('[data-line-quantity]');
              const amount = rect('[data-line-total]');
              return {
                actionOffset: Math.abs((remove.top + remove.height / 2) - (details.top + details.height / 2)),
                quantityOffset: Math.abs((quantity.top + quantity.height / 2) - (amount.top + amount.height / 2)),
                overlap: quantity.right > amount.left,
                actionsFit: actions.left >= header.left && actions.right <= header.right,
                overflow: node.scrollWidth > node.clientWidth,
              };
            });
            expect(geometry.actionOffset).toBeLessThanOrEqual(1);
            expect(geometry.quantityOffset).toBeLessThanOrEqual(1);
            expect(geometry.overlap).toBe(false);
            expect(geometry.actionsFit).toBe(true);
            expect(geometry.overflow).toBe(false);
          }
        }
        await checkRows();
        const oil = rows.filter({ hasText: 'Refined Oil (Rara)' });
        await oil.getByRole('button', { name: 'Price details for Refined Oil (Rara)', exact: true }).click();
        await page.getByRole('spinbutton', { name: 'Selling price per liter for Refined Oil (Rara)', exact: true }).fill('1234567.89');
        await page.keyboard.press('Escape');
        await expect(register).toHaveAttribute('aria-busy', 'false');
        await checkRows();
        await oil.getByRole('button', { name: 'Increase quantity', exact: true }).click();
        await expect(oil.getByRole('spinbutton', { name: 'Quantity for Refined Oil (Rara)', exact: true })).toHaveValue('2');
        await checkRows();
        await page.screenshot({ path: info.outputPath(`bill-${width}-${touch ? 'touch' : 'mouse'}.png`), animations: 'disabled' });
      });
    }
  });
}
