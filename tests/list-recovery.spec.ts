import { test, expect } from '@playwright/test';

test('customer search recovers directly from the empty result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 828 });
  await page.goto('/khata');
  await page.getByRole('button', { name: 'Add Customer', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add New Customer', exact: true });
  await dialog.getByLabel('Customer name', { exact: true }).fill('Search recovery customer');
  await dialog.getByLabel('Phone number', { exact: true }).fill('9800000087');
  await dialog.getByRole('button', { name: 'Save Customer', exact: true }).click();
  await expect(dialog).toBeHidden();
  const search = page.getByRole('textbox', { name: 'Search customers', exact: true });
  await search.fill('no-matching-person');
  await expect(page.getByText('No matching customers', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(page.getByRole('list', { name: 'Customer accounts', exact: true })).toContainText('Search recovery customer');
});

test('stock history clears search while keeping the selected product', async ({ page }) => {
  await page.goto('/inventory');
  await page.getByRole('button', { name: 'More actions for Eggs', exact: true }).last().click();
  const deletion = page.getByRole('menuitem', { name: 'Delete Product', exact: true });
  await expect(deletion).toHaveAttribute('data-variant', 'destructive');
  await expect(page.getByRole('menu').getByRole('separator')).toBeVisible();
  await page.getByRole('menuitem', { name: 'View Movements Ledger', exact: true }).click();
  await expect(page).toHaveURL(/inventory\/history\?product=/);
  const product = new URL(page.url()).searchParams.get('product');
  await page.getByRole('textbox', { name: 'Search history', exact: true }).fill('no-matching-movement');
  await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
  await page.getByRole('link', { name: 'Clear filters', exact: true }).click();
  expect(new URL(page.url()).searchParams.get('product')).toBe(product);
  await expect(page.getByRole('textbox', { name: 'Search history', exact: true })).toHaveValue('');
});

test('long search text wraps without breaking the empty delivery state', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 828 });
  await page.goto('/delivery');
  await page.getByRole('textbox', { name: 'Search deliveries', exact: true }).fill('x'.repeat(180));
  await expect(page.getByText(/^No deliveries matching/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
