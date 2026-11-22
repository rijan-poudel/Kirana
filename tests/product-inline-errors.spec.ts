import { test, expect } from '@playwright/test';

for (const width of [320, 1366]) {
  test(`product fields show errors where they can be fixed at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/inventory');
    await page.getByRole('button', { name: 'Add product', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Add New Product', exact: true });
    const name = dialog.getByLabel('Product Name *', { exact: true });
    const price = dialog.getByLabel('Selling price for 1 packet (Rs.)', { exact: true });
    const save = dialog.getByRole('button', { name: 'Save Product', exact: true });
    await save.click();
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await expect(name).toHaveAccessibleDescription('Enter a product name.');
    await name.fill('   ');
    await price.fill('50');
    await save.click();
    await expect(name).toBeFocused();
    await expect(name).toHaveAccessibleDescription('Enter a product name.');
    await price.fill('');
    await name.fill(`Inline validation ${width}`);
    await expect(name).not.toHaveAttribute('aria-invalid', 'true');
    await save.click();
    await expect(price).toBeFocused();
    await expect(price).toHaveAccessibleDescription('Enter a selling price.');
    await price.fill('50');
    const cost = dialog.getByLabel('Cost of 1 packet (Rs.)', { exact: true });
    await cost.fill('-1');
    await save.click();
    await expect(cost).toBeFocused();
    await expect(cost).toHaveAccessibleDescription('Enter a purchase cost of zero or more.');
    await cost.fill('30');
    await expect(cost).not.toHaveAttribute('aria-invalid', 'true');
    await dialog.getByText('Photo, expiry & low stock alert', { exact: true }).click();
    const limit = dialog.getByLabel('Low Stock Alert At', { exact: true });
    await limit.fill('-1');
    await dialog.getByText('Photo, expiry & low stock alert', { exact: true }).click();
    await save.click();
    await expect(limit).toBeVisible();
    await expect(limit).toBeFocused();
    await expect(limit).toHaveAccessibleDescription('Enter an alert quantity of zero or more.');
    await expect(dialog.getByText('Enter an alert quantity of zero or more.', { exact: true })).toBeInViewport();
    await page.screenshot({ path: info.outputPath(`product-error-${width}.png`), animations: 'disabled' });
    await limit.fill('5');
    await expect(limit).not.toHaveAttribute('aria-invalid', 'true');
    await save.click();
    await expect(dialog).toBeHidden();
  });
}


test('restoring a product draft clears errors from the empty form', async ({ page }) => {
  await page.goto('/inventory');
  await page.getByRole('button', { name: 'Add product', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add New Product', exact: true });
  const name = dialog.getByLabel('Product Name *', { exact: true });
  await name.fill('Restored product validation');
  await dialog.getByLabel('Selling price for 1 packet (Rs.)', { exact: true }).fill('50');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Add product', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save Product', exact: true }).click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByRole('button', { name: 'Continue draft', exact: true }).click();
  await expect(name).toHaveValue('Restored product validation');
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
  await dialog.getByRole('button', { name: 'Save Product', exact: true }).click();
  await expect(dialog).toBeHidden();
});
