import { expect, test } from "@playwright/test";

for (const width of [320, 390, 640, 838, 1090, 1366]) {
  test(`navigation stays at the top at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Shop navigation', exact: true });
    await expect(nav).toBeVisible();
    for (const label of ['Sales', 'Khata', 'Stock']) await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    await expect(page.locator('.mobile-bottom-nav')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Phone scanner', exact: true })).toHaveCount(0);
    const box = (await nav.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(120);
    const menu = nav.getByRole('button', { name: 'Workflows', exact: true });
    await menu.click();
    await expect(page.getByRole('menuitem', { name: 'Purchases', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await nav.getByRole('link', { name: 'Khata', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Customer Khata', exact: true })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Khata', exact: true })).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('missing saved items remain visible and can be removed without losing valid items', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('milan-grocery-cart-v2', JSON.stringify([{ productId: 'product-from-previous-catalog', quantity: 2, unitName: 'Carton', rate: 800 }])));
  await page.goto('/');
  const missing = page.locator('[data-missing-cart-line]');
  await expect(missing).toContainText('Saved item unavailable');
  await expect(missing).toContainText('2 Carton');
  await expect(page.getByRole('button', { name: 'Proceed to Payment', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Add one Dozen of Eggs', exact: true }).click();
  await missing.getByRole('button', { name: 'Remove unavailable item', exact: true }).click();
  await expect(missing).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Current bill items', exact: true })).toContainText('Eggs');
  await expect(page.getByRole('button', { name: 'Proceed to Payment', exact: true })).toBeEnabled();
});
