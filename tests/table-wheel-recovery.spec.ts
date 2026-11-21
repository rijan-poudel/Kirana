import { test, expect } from '@playwright/test';

test('wide stock tables retain Shift+wheel after clearing an empty search', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 828 });
  await page.goto('/inventory');
  const search = page.getByRole('searchbox', { name: 'Search stock', exact: true });
  await search.fill('unmatched-table-recovery');
  await expect(page.getByText('No matching products', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).first().click();
  const table = page.getByRole('region', { name: 'Kirana Product Catalog and Stock', exact: true });
  await expect(table).toBeVisible();
  // Exercise the shared scroller with a wide record layout.
  await table.locator("table").evaluate(el => { el.style.minWidth = "1100px"; });
  expect(await table.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await table.hover();
  const top = await page.evaluate(() => scrollY);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, 120);
  await page.keyboard.up('Shift');
  await expect.poll(() => table.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(top);
});
