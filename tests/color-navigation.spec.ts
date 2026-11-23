import { test, expect } from '@playwright/test';

for (const width of [320, 838, 1366]) {
  test(`navigation colors and highlight follow the page at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Shop navigation', exact: true });
    const highlight = nav.locator('[data-nav-highlight]');
    await expect(highlight).toBeVisible();
    expect(await nav.evaluate(el => getComputedStyle(el).backgroundImage)).toContain('linear-gradient');
    expect(parseFloat(await highlight.evaluate(el => getComputedStyle(el).borderRadius))).toBeGreaterThanOrEqual(22);
    const header = (await nav.boundingBox())!;
    for (const name of ['Khata', 'Stock', 'Sales']) {
      await nav.getByRole('link', { name, exact: true }).click();
      const active = nav.getByRole('link', { name, exact: true });
      await expect(active).toHaveAttribute('aria-current', 'page');
      await expect.poll(async () => {
        const [a, h] = await Promise.all([active.boundingBox(), highlight.boundingBox()]);
        return a && h ? Math.abs(a.x - h.x) + Math.abs(a.width - h.width) : 999;
      }).toBeLessThan(1);
      await expect.poll(() => active.evaluate(el => getComputedStyle(el).color)).toBe('rgb(41, 71, 35)');
      expect((await nav.boundingBox())!.y).toBe(header.y);
    }
    const inactive = nav.getByRole('link', { name: 'Khata', exact: true });
    await inactive.hover();
    await expect.poll(() => inactive.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(232, 241, 224)');
    await nav.getByRole('button', { name: 'Workflows', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Review sales', exact: true }).click();
    await expect(nav.getByRole('button', { name: 'Workflows', exact: true })).toHaveAttribute('data-shop-nav-active', 'true');
    expect(await highlight.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(189, 219, 165)');
    expect(await page.locator('html').evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('none');
    expect(await page.locator('body').evaluate(el => getComputedStyle(el, '::selection').backgroundColor)).toBe('rgb(232, 241, 224)');
    // A short report can fit entirely on desktop Linux. Exercise native wheel
    // scrolling in an overflowing viewport, rather than assuming it overflows.
    await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
    await page.setViewportSize({ width, height: 400 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeGreaterThan(0);
    await page.mouse.move(Math.min(width - 24, 200), 350);
    await page.mouse.wheel(0, 450);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await page.setViewportSize({ width, height: 828 });
    await page.screenshot({ path: info.outputPath(`colors-${width}.png`), animations: 'disabled' });
  });
}

test('navigation respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const highlight = page.locator('[data-nav-highlight]');
  await expect(highlight).toBeVisible();
  expect(parseFloat(await highlight.evaluate(el => getComputedStyle(el).transitionDuration))).toBeLessThanOrEqual(0.001);
});
