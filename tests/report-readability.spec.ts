import { test, expect } from '@playwright/test';

for (const width of [320, 838, 1366]) {
  test(`weekly reports remain clear without sales at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/reports');
    await expect(page.getByText('No sales in the last 7 days', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sales by category', exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`reports-${width}.png`), fullPage: true, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
