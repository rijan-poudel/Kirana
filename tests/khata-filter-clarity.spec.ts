import { test, expect } from '@playwright/test';

for (const width of [320, 838, 1366]) {
  test(`khata separates filters from optional totals at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/khata');
    const filters = page.getByRole('region', { name: 'Customer balance overview', exact: true });
    await expect(filters).not.toContainText('Rs.');
    const all = filters.getByRole('button', { name: 'All customers', exact: true });
    const owes = filters.getByRole('button', { name: 'Customers owe you', exact: true });
    const advance = filters.getByRole('button', { name: 'Customer advances', exact: true });
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(await owes.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe('1px');
    await owes.click();
    await expect(owes).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toHaveAttribute('aria-pressed', 'false');
    await advance.click();
    await expect(advance).toHaveAttribute('aria-pressed', 'true');
    const total = page.getByText('Total Outstanding', { exact: true });
    await expect(total).toBeHidden();
    await page.getByText('Account summary & tools', { exact: true }).click();
    await expect(total).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
