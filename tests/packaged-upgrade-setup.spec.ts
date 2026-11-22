import { test, expect } from '@playwright/test';
import { prepareUpgradeShop } from '../scripts/packaged-update-setup.mjs';

test('upgrade verification completes fresh onboarding without changing configured shops', async ({ page }) => {
  test.skip(process.env.KIRANA_E2E_SETUP !== '1', 'Requires an empty upgrade-test shop.');
  await page.goto('/settings?section=updates');
  expect(await prepareUpgradeShop(page)).toBe(true);
  await page.goto('/settings?section=updates');
  await expect(page.getByRole('heading', { name: 'Shop settings', exact: true })).toBeVisible();
  expect(await prepareUpgradeShop(page)).toBe(false);
  await page.goto('/settings?section=shop');
  await expect(page.getByRole('textbox', { name: 'Company / shop name', exact: true })).toHaveValue('Release upgrade verification');
});
