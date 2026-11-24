import { test, expect } from '@playwright/test';

test.skip(process.env.KIRANA_E2E_CUSTOMERS !== '1', 'Requires isolated customer accounts.');
for (const width of [320, 838, 1366]) {
  test(`customer rows reveal statements without competing actions at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/khata');
    const list = page.getByRole('list', { name: 'Customer accounts', exact: true });
    const first = list.getByRole('listitem').filter({ hasText: 'Fixture customer 000' });
    await expect(first.getByRole('button', { name: 'Statement', exact: true })).toHaveCount(0);
    await expect(first.getByRole('button', { name: 'Record payment', exact: true })).toBeVisible();
    const before = await list.boundingBox();
    const scrollBefore = await page.evaluate(() => scrollY);
    await first.getByRole('button', { name: 'View account for Fixture customer 000', exact: true }).click();
    let preview = page.getByRole('dialog', { name: 'Fixture customer 000', exact: true });
    await expect(preview).toBeVisible();
    await expect(preview.getByRole('button', { name: 'Copy statement summary', exact: true })).toBeHidden();
    await page.screenshot({ path: info.outputPath(`khata-preview-${width}.png`), animations: 'disabled' });
    if (width >= 768) {
      await expect(list).toBeVisible();
      await expect(preview).toBeFocused();
      const [left, right] = await Promise.all([list.boundingBox(), preview.boundingBox()]);
      expect(left!.width).toBe(before!.width);
      expect(left!.x).toBe(before!.x);
      expect(left!.y).toBe(before!.y);
      expect(await page.evaluate(() => scrollY)).toBe(scrollBefore);
      expect(right!.x).toBeGreaterThan(left!.x + 100);
      const header = (await page.locator('#shop-header').boundingBox())!;
      expect(right!.y).toBeGreaterThanOrEqual(header.y + header.height + 15);
      expect(right!.y + right!.height).toBeLessThanOrEqual(828);
      await page.getByRole('textbox', { name: 'Search customers', exact: true }).fill('Fixture customer 001');
      await list.getByRole('button', { name: 'View account for Fixture customer 001', exact: true }).click();
      preview = page.getByRole('dialog', { name: 'Fixture customer 001', exact: true });
      await expect(preview).toBeVisible();
      await expect(preview.getByRole('button', { name: 'Refund Advance', exact: true })).toBeVisible();
      await preview.getByRole('button', { name: 'Close statement', exact: true }).click();
      await expect(preview).toBeHidden();
      await expect(list.getByRole('button', { name: 'View account for Fixture customer 001', exact: true })).toBeFocused();
    } else {
      await page.keyboard.press('Escape');
      await expect(preview).toBeHidden();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`khata-list-${width}.png`), animations: 'disabled' });
  });
}

test('payment refreshes the selected preview while the customer list stays available', async ({ page }) => {
  await page.setViewportSize({ width: 838, height: 828 });
  await page.goto('/khata');
  await page.getByRole('button', { name: 'View account for Fixture customer 003', exact: true }).click();
  const preview = page.getByRole('dialog', { name: 'Fixture customer 003', exact: true });
  await preview.getByRole('button', { name: 'Record payment', exact: true }).click();
  const payment = page.getByRole('dialog', { name: 'Record payment', exact: true });
  await expect(payment).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(payment).toBeHidden();
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: 'Record payment', exact: true }).click();
  await payment.getByLabel('Amount received (Rs.)', { exact: true }).fill('10');
  await payment.getByRole('button', { name: 'Save payment', exact: true }).click();
  await expect(payment).toBeHidden();
  await expect(preview).toBeVisible();
  await expect(preview.locator('[data-slot="dialog-header"]')).toContainText('90.00');
  await expect(page.getByRole('list', { name: 'Customer accounts', exact: true })).toBeVisible();
});

test('account summary floats without moving the list or resizing filters', async ({ page }) => {
  await page.setViewportSize({ width: 838, height: 828 });
  await page.goto('/khata');
  const list = page.getByRole('list', { name: 'Customer accounts', exact: true });
  const before = (await list.boundingBox())!;
  const pageTop = await page.evaluate(() => scrollY);
  await page.getByRole('button', { name: 'Account summary & tools', exact: true }).click();
  const summary = page.getByRole('dialog', { name: 'Account summary & tools', exact: true });
  await expect(summary).toBeVisible();
  const after = (await list.boundingBox())!;
  expect(after.x).toBe(before.x);
  expect(after.y).toBe(before.y);
  expect(after.width).toBe(before.width);
  expect(await page.evaluate(() => scrollY)).toBe(pageTop);
  await summary.getByRole('button', { name: 'Close account summary', exact: true }).click();
  const filters = page.getByRole('region', { name: 'Customer balance overview', exact: true });
  const buttons = filters.getByRole('button');
  const widths = await buttons.evaluateAll(es => es.map(e => e.getBoundingClientRect().width));
  await filters.getByRole('button', { name: 'Customers owe you', exact: true }).click();
  expect(await buttons.evaluateAll(es => es.map(e => e.getBoundingClientRect().width))).toEqual(widths);
  await page.getByRole('button', { name: 'Account summary & tools', exact: true }).click();
  await summary.getByRole('button', { name: 'Bulk add customers', exact: true }).click();
  const bulk = page.getByRole('dialog', { name: 'Bulk add customers', exact: true });
  await expect(bulk).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bulk).toBeHidden();
});
