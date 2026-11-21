import { test, expect } from '@playwright/test';

test('an excessive discount can be corrected in checkout and the sale completed', async ({ page }) => {
  await page.setViewportSize({ width: 838, height: 828 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Add one liter of Milk (Fresh)', exact: true }).click();
  await page.getByRole('button', { name: 'Add one Dozen of Eggs', exact: true }).click();
  await page.getByRole('button', { name: '+ Discount / Round-off', exact: true }).click();
  await page.getByRole('button', { name: '-10%', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Proceed to Payment', exact: true }).click();
  const complete = page.getByRole('button', { name: /Complete Sale/ });
  await expect(complete).toBeDisabled();
  await expect(page.getByRole('status').filter({ hasText: 'The discount leaves Milk (Fresh) at Rs. 57.60, below its minimum of Rs. 58.00.' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove discount', exact: true }).click();
  await expect(complete).toBeEnabled();
  await page.getByRole('button', { name: 'Exact', exact: true }).click();
  await complete.click();
  await expect(page.getByRole('heading', { name: 'Sale Completed!', exact: true })).toBeVisible();
});
