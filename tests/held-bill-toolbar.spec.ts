import { expect, test } from '@playwright/test';

for (const width of [320, 390, 768, 838, 1090, 1366]) {
  test(`held bills stay in the bill toolbar at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Add one Dozen of Eggs', exact: true }).click();
    const billTab = page.getByRole('button', { name: /^Current Bill/ });
    const tabHeight = width < 768 ? (await billTab.boundingBox())!.height : 0;
    if (width < 768) await billTab.click();
    const toolbar = page.locator('[data-bill-toolbar]');
    const before = (await toolbar.boundingBox())!;
    await toolbar.getByRole('button', { name: 'Hold current bill', exact: true }).click();
    const held = toolbar.getByRole('button', { name: 'Held bills (1)', exact: true });
    await expect(held).toBeVisible();
    expect((await toolbar.boundingBox())!.height).toBeCloseTo(before.height, 0);
    await expect(page.locator('header.sticky').getByRole('button', { name: /Held bills/ })).toHaveCount(0);
    const circle = (await held.boundingBox())!;
    expect(circle.width).toBeCloseTo(circle.height, 0);
    expect(await held.evaluate(node => parseFloat(getComputedStyle(node).borderRadius))).toBeGreaterThanOrEqual(circle.width / 2);
    expect(circle.x + circle.width).toBeLessThanOrEqual(before.x + before.width);
    if (width < 768) await page.getByRole('button', { name: 'Products', exact: true }).click();
    await page.getByRole('button', { name: 'Add one liter of Milk (Fresh)', exact: true }).click();
    if (width < 768) await page.getByRole('button', { name: /^Current Bill/ }).click();
    if (width < 768) expect((await billTab.boundingBox())!.height).toBeCloseTo(tabHeight, 0);
    const controls = await toolbar.getByRole('button').all();
    let previousRight = before.x;
    for (const control of controls) {
      const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(previousRight);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      previousRight = box.x + box.width;
    }
    expect((await toolbar.boundingBox())!.height).toBeCloseTo(before.height, 0);
    await held.click();
    const list = page.getByRole('dialog', { name: 'Held bills', exact: true });
    await expect(list).toContainText('Eggs');
    const popup = (await list.boundingBox())!;
    expect(popup.x).toBeGreaterThanOrEqual(0);
    expect(popup.x + popup.width).toBeLessThanOrEqual(width);
    await list.getByTitle('Click to restore this bill').click();
    const register = page.getByRole('region', { name: 'Current bill items', exact: true });
    await expect(register).toContainText('Eggs');
    await expect(register).not.toContainText('Milk (Fresh)');
    await expect(page.getByRole('button', { name: 'Proceed to Payment', exact: true })).toBeEnabled();
    await held.click();
    await expect(list).toContainText('Milk (Fresh)');
    await list.getByRole('button', { name: 'Discard Milk (Fresh)', exact: true }).click();
    await expect(held).toHaveCount(0);
    await expect(register).toContainText('Eggs');
    expect((await toolbar.boundingBox())!.height).toBeCloseTo(before.height, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`held-toolbar-${width}.png`), animations: 'disabled' });
  });
}
