import { test, expect } from '@playwright/test';

test.skip(process.env.KIRANA_E2E_BROAD !== '1', 'Requires the isolated history fixture.');
for (const width of [390, 838, 1366]) {
  test(`stock history reveals cost details on demand at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/inventory/history');
    const records = width < 768
      ? page.getByRole('list', { name: 'Stock movement history', exact: true })
      : page.getByRole('region', { name: 'Stock movement history', exact: true });
    const details = records.locator('details').first();
    const cost = details.getByText(/Purchase cost/);
    await expect(cost).toBeHidden();
    await details.getByText('More details', { exact: true }).click();
    await expect(cost).toBeVisible();
    await details.getByText('More details', { exact: true }).click();
    await expect(cost).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('report tables keep mouse scrolling after search recovery', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 828 });
  await page.goto('/reports?date=2026-10-15&tab=transactions');
  await page.getByRole('textbox', { name: 'Search transactions', exact: true }).fill('no-matching-transaction');
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
  const table = page.getByRole('region', { name: 'Transaction table', exact: true });
  await expect(table).toBeVisible();
  expect(await table.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await table.hover();
  const top = await page.evaluate(() => scrollY);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, 120);
  await page.keyboard.up('Shift');
  await expect.poll(() => table.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(top);
});
