import { test, expect } from '@playwright/test';

test('credit confirmation shows the saved bill amount rather than the old account balance', async ({ page }, info) => {
  await page.goto('/khata');
  await page.getByRole('button', { name: 'Add Customer', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Add New Customer', exact: true });
  const name = `Confirmation customer ${Date.now()}`;
  await form.getByLabel('Customer name', { exact: true }).fill(name);
  await form.getByLabel('Phone number', { exact: true }).fill('9800000075');
  await form.getByText('Address & credit limit · Optional', { exact: true }).click();
  await form.getByLabel('Credit limit (Rs.)', { exact: true }).fill('1000');
  await form.getByRole('button', { name: 'Save Customer', exact: true }).click();
  await expect(form).toBeHidden();
  await page.goto('/');
  await page.getByRole('button', { name: 'Add one Dozen of Eggs', exact: true }).click();
  const customer = page.getByRole('combobox', { name: 'Type customer name', exact: true });
  await customer.fill(name);
  await customer.press('Enter');
  await page.getByRole('button', { name: 'Proceed to Payment', exact: true }).click();
  await page.getByRole('radio', { name: 'Udharo', exact: true }).click();
  await page.getByRole('button', { name: /Complete Sale/ }).click();
  await expect(page.getByRole('heading', { name: 'Sale Completed!', exact: true })).toBeVisible();
  await expect(page.locator('[data-payment-panel]').getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText('Added to khata:', { exact: true }).locator('..')).toContainText('192.00');
  await expect(page.getByText('Outstanding balance:', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('credit-completed.png'), animations: 'disabled' });
});
