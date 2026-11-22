import { test, expect } from '@playwright/test';

const workflows = [
  { route: '/suppliers', summary: 'Supplier balance summary', close: 'Close supplier summary', anchor: 'Supplier balance overview', kind: 'region' as const },
  { route: '/delivery', summary: 'Delivery summary', close: 'Close delivery summary', anchor: 'Delivery overview', kind: 'region' as const },
  { route: '/bills', summary: 'Purchase totals & photo storage', close: 'Close purchase summary', anchor: 'Search bills', kind: 'textbox' as const },
];
for (const width of [320, 838, 1366]) {
  for (const flow of workflows) {
    test(`${flow.route} summary floats without moving its workspace at ${width}px`, async ({ page }, info) => {
      test.skip(process.env.KIRANA_E2E_BROAD !== '1', 'Requires supplier fixtures.');
      await page.setViewportSize({ width, height: 828 });
      await page.goto(flow.route);
      const anchor = page.getByRole(flow.kind, { name: flow.anchor, exact: true });
      const before = await anchor.boundingBox();
      const trigger = page.getByRole('button', { name: flow.summary, exact: true });
      await trigger.click();
      const popup = page.getByRole('dialog', { name: flow.summary, exact: true });
      await expect(popup).toBeVisible();
      expect((await anchor.boundingBox())!.y).toBe(before!.y);
      await page.screenshot({ path: info.outputPath(`floating-summary-${width}.png`), animations: 'disabled' });
      await page.getByRole('button', { name: flow.close, exact: true }).click();
      await expect(popup).toBeHidden();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.keyboard.press('Escape');
      await expect(popup).toBeHidden();
      await expect(trigger).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}

test('filing a bill dismisses purchase tools and keeps the editor independent', async ({ page }) => {
  await page.goto('/bills');
  const trigger = page.getByRole('button', { name: 'Purchase totals & photo storage', exact: true });
  await trigger.click();
  await page.getByRole('button', { name: 'File bill only', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'New bill', exact: true });
  await expect(editor).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Purchase totals & photo storage', exact: true })).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  await expect(trigger).toBeVisible();
});
