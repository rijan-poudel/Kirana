import { test, expect } from '@playwright/test';

for (const width of [320, 838]) {
  test(`long popup controls stay reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 560 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Profile and quick settings', exact: true }).click();
    await page.getByRole('button', { name: /Keyboard shortcuts/i }).click();
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Ctrl+Shift+B', { exact: true })).toBeAttached();
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.evaluate(el => { el.scrollTop = el.scrollHeight; });
    const close = dialog.getByRole('button', { name: 'Close', exact: true });
    const [bounds, button] = await Promise.all([dialog.boundingBox(), close.boundingBox()]);
    expect(button!.y).toBeGreaterThanOrEqual(bounds!.y);
    expect(button!.y + button!.height).toBeLessThanOrEqual(bounds!.y + bounds!.height);
    await close.click();
    await expect(dialog).toBeHidden();
  });
}
