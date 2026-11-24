import { test, expect } from '@playwright/test';

for (const width of [320, 838]) {
  test(`screen search supports mouse recovery and closing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/');
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Jump to a screen', exact: true });
    const search = dialog.getByRole('combobox');
    await search.fill('no-matching-screen');
    await expect(dialog.getByText('No matching screens', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Clear search', exact: true }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await search.fill('stock');
    await dialog.getByRole('button', { name: 'Close screen search', exact: true }).click();
    await expect(dialog).toBeHidden();
    await page.keyboard.press('Control+k');
    await expect(search).toHaveValue('');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
}

test('settings uses the shared selected pill and preserves section navigation', async ({ page }) => {
  await page.goto('/settings?section=shop');
  const sections = page.getByRole('navigation', { name: 'Settings sections', exact: true });
  const shop = sections.getByRole('link', { name: 'Shop details', exact: true });
  await expect(shop).toHaveAttribute('aria-current', 'page');
  expect(await shop.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(189, 219, 165)');
  await sections.getByRole('link', { name: 'Backups', exact: true }).click();
  await expect(page).toHaveURL('/settings');
  await expect(sections.getByRole('link', { name: 'Backups', exact: true })).toHaveAttribute('aria-current', 'page');
});
