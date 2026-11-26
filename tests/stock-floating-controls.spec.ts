import { test, expect } from '@playwright/test';

for (const width of [320, 838, 1366]) {
  test(`stock panels float without moving products at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/inventory');
    const catalog = width < 768
      ? page.getByRole('list', { name: 'Product stock', exact: true })
      : page.getByRole('table', { name: 'Kirana Product Catalog and Stock', exact: true });
    const catalogY = async () => page.evaluate(() => {
      const el = window.innerWidth < 768
        ? document.querySelector('[aria-label="Product stock"]')
        : document.querySelector('[aria-label="Kirana Product Catalog and Stock"]');
      // Throw rather than report 0: a catalog that has not rendered yet would
      // otherwise read as a real position of 0 and turn a first-paint race into
      // a baffling "expected 0, received 904.75" mismatch.
      if (!el) throw new Error("the product catalog is not in the document");
      return el.getBoundingClientRect().top + window.scrollY;
    });
    // Take the baseline only once the catalog is really on screen.
    await expect(catalog).toBeVisible();
    const before = await catalogY();
    const filters = page.getByRole('button', { name: 'Category & supplier', exact: true });
    await filters.click();
    const panel = page.getByRole('dialog', { name: 'Stock filters', exact: true });
    await expect(panel).toBeVisible();
    expect(await catalogY()).toBeCloseTo(before, 0);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(filters).toBeFocused();
    await filters.click();
    await page.getByRole('button', { name: 'Dairy', exact: true }).click();
    await panel.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(filters).toContainText('1');
    await expect(catalog).toContainText('Milk (Fresh)');
    await expect(catalog).not.toContainText('Wai Wai Noodles');
    await filters.click();
    await panel.getByRole('button', { name: 'Reset category & supplier', exact: true }).click();
    await panel.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(catalog).toContainText('Wai Wai Noodles');
    await page.getByRole('button', { name: 'Stock summary & tools', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Import products', exact: true })).toBeVisible();
    expect(await catalogY()).toBeCloseTo(before, 0);
    await page.screenshot({ path: info.outputPath(`stock-summary-${width}.png`), animations: 'disabled' });
    await page.getByRole('button', { name: 'Import products', exact: true }).click();
    const bulk = page.getByRole('dialog', { name: 'Add multiple products', exact: true });
    await expect(bulk).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(bulk).toBeHidden();
    await page.getByRole('button', { name: 'Stock summary & tools', exact: true }).click();
    await page.getByRole('button', { name: 'Print Labels', exact: true }).click();
    const labels = page.getByRole('dialog', { name: 'Print Barcode & Price Labels', exact: true });
    await expect(labels).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(labels).toBeHidden();
    await expect(page.getByRole('searchbox', { name: 'Search stock', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
