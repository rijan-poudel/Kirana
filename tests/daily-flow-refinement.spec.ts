import { expect, test } from '@playwright/test';

for (const width of [320, 838, 1366]) {
  test(`stock and customer workspaces reveal secondary tools at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/inventory');
    await expect(page.getByRole('button', { name: 'Add product', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Record purchase', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Import products', exact: true })).toBeHidden();
    const filters = page.getByRole('button', { name: 'Category & supplier', exact: true });
    await expect(filters).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('combobox', { name: 'Supplier', exact: true })).toBeHidden();
    await filters.click();
    await expect(page.getByRole('combobox', { name: 'Supplier', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Dairy', exact: true }).click();
    await filters.click();
    await expect(filters).toContainText('1');
    const reset = page.getByRole('button', { name: 'Clear filters', exact: true });
    await reset.first().click();
    await expect(page.getByRole('searchbox', { name: 'Search stock', exact: true })).toBeFocused();
    await page.getByText('Stock summary & tools', { exact: true }).click();
    await expect(page.getByRole('button', { name: 'Import products', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Product details for Wai Wai Noodles', exact: true }).click();
    const details = page.getByRole('dialog').last();
    await expect(details).toContainText('Barcode');
    await expect(details).toContainText('Packs');
    await page.keyboard.press('Escape');
    await page.goto('/khata');
    await expect(page.getByRole('button', { name: 'Bulk add customers', exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: /^With Dues/ })).toHaveCount(0);
    const summary = page.getByRole('region', { name: 'Customer balance overview', exact: true });
    await summary.getByRole('button', { name: /^Customers owe you/ }).click();
    await expect(summary.getByRole('button', { name: /^Customers owe you/ })).toHaveAttribute('aria-pressed', 'true');
    const regular = page.getByRole('button', { name: /Regulars/ });
    await regular.click();
    await expect(regular).toHaveAttribute('aria-pressed', 'true');
    await regular.click();
    await expect(summary.getByRole('button', { name: /^All customers/ })).toHaveAttribute('aria-pressed', 'true');
    await page.getByText('Account summary & tools', { exact: true }).click();
    await expect(page.getByRole('button', { name: 'Bulk add customers', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`khata-${width}.png`), animations: 'disabled' });
  });

  test(`checkout keeps guidance and invoice options out of the primary flow at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Add one Dozen of Eggs', exact: true }).click();
    if (width < 768) await page.getByRole('button', { name: /^Current Bill/ }).click();
    await page.getByRole('button', { name: 'Proceed to Payment', exact: true }).click();
    const heading = page.getByRole('heading', { name: 'Tender & Checkout', exact: true });
    await expect(heading).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Issue a PAN invoice', exact: true })).toBeHidden();
    await page.getByRole('button', { name: 'About payment methods', exact: true }).click();
    await expect(page.getByText('Enter the cash received. Any change or unpaid balance is shown below.', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(heading).toBeVisible();
    await page.getByText('Invoice options', { exact: true }).click();
    await expect(page.getByRole('checkbox', { name: 'Issue a PAN invoice', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Exact', exact: true }).click();
    const complete = page.getByRole('button', { name: /Complete Sale/ });
    await expect(complete).toBeEnabled();
    const box = (await complete.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(828);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`checkout-${width}.png`), animations: 'disabled' });
  });
}
