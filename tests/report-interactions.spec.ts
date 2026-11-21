import { test, expect } from '@playwright/test';

for (const width of [320, 838, 1366]) {
  test(`report controls stay readable and stationary at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/reports');
    const selected = page.getByRole('tab', { name: 'Overview', exact: true });
    await expect(selected).toHaveAttribute('aria-selected', 'true');
    const color = await selected.evaluate(el => getComputedStyle(el).color);
    await selected.hover();
    expect(await selected.evaluate(el => getComputedStyle(el).color)).toBe(color);
    const range = page.getByRole('button', { name: 'Range view', exact: true });
    await expect(range).toBeEnabled();
    const before = (await range.boundingBox())!;
    await range.click();
    const dialog = page.getByRole('dialog', { name: 'Report range', exact: true });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    const after = (await range.boundingBox())!;
    expect(Math.abs(before.x - after.x)).toBeLessThan(1);
    expect(Math.abs(before.y - after.y)).toBeLessThan(1);
    const tabs = page.getByRole('tablist');
    expect(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await range.click();
    await page.getByRole('button', { name: 'Apply dates', exact: true }).click();
    await expect(page).toHaveURL(/from=.*to=/);
    await expect(page.getByRole('button', { name: 'Day view', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`range-${width}.png`), animations: 'disabled' });
  });
}

test('category strip can be moved with a mouse button', async ({ page }) => {
  await page.setViewportSize({ width: 838, height: 828 });
  await page.goto('/');
  const next = page.getByRole('button', { name: 'Next categories', exact: true });
  await expect(next).toBeVisible();
  const strip = next.locator('..').locator('div').first();
  const before = await strip.evaluate(el => el.scrollLeft);
  await next.click();
  expect(await strip.evaluate(el => el.scrollLeft)).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Previous categories', exact: true }).click();
  const reset = await strip.evaluate(el => el.scrollLeft);
  await strip.hover();
  const pageY = await page.evaluate(() => scrollY);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, 120);
  await page.keyboard.up('Shift');
  await expect.poll(() => strip.evaluate(el => el.scrollLeft)).toBeGreaterThan(reset);
  expect(await page.evaluate(() => scrollY)).toBe(pageY);
});
