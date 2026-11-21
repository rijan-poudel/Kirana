import { test, expect } from '@playwright/test';

for (const route of ['/inventory', '/count', '/reorder']) {
  test(`category controls support a mouse on ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 828 });
    await page.goto(route);
    if (route === '/inventory') await page.getByRole('button', { name: 'Category & supplier', exact: true }).click();
    if (route === '/reorder') {
      await expect(page.getByText('No low or out-of-stock products', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Next categories', exact: true })).toHaveCount(0);
      return;
    }
    const previous = page.getByRole('button', { name: 'Previous categories', exact: true });
    const next = page.getByRole('button', { name: 'Next categories', exact: true });
    await expect(previous).toBeDisabled();
    await expect(next).toBeEnabled();
    await next.click();
    await expect(previous).toBeEnabled();
    const strip = next.locator("..").locator("div").first();
    await strip.hover();
    await page.keyboard.down("Shift");
    await page.mouse.wheel(0, 10000);
    await page.keyboard.up("Shift");
    await expect(next).toBeDisabled();
    await previous.click();
    await expect(next).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
