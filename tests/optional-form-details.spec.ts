import { test, expect } from '@playwright/test';

test('customer optional details remain in the draft and reopen when restored', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/khata');
  await page.getByRole('button', { name: 'Add Customer', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add New Customer', exact: true });
  await expect(dialog.getByLabel('Address (optional)', { exact: true })).toBeHidden();
  await dialog.getByLabel('Customer name', { exact: true }).fill('Draft contact check');
  await dialog.getByLabel('Phone number', { exact: true }).fill('9800000073');
  await dialog.getByText('Address & credit limit · Optional', { exact: true }).click();
  await dialog.getByLabel('Address (optional)', { exact: true }).fill('Gaindakot');
  await dialog.getByLabel('Credit limit (Rs.)', { exact: true }).fill('750');
  await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add Customer', exact: true }).click();
  await dialog.getByRole('button', { name: 'Continue draft', exact: true }).click();
  await expect(dialog.getByLabel('Customer name', { exact: true })).toHaveValue('Draft contact check');
  await expect(dialog.getByLabel('Address (optional)', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Address (optional)', { exact: true })).toHaveValue('Gaindakot');
  await expect(dialog.getByLabel('Credit limit (Rs.)', { exact: true })).toHaveValue('750');
  await page.screenshot({ path: info.outputPath('customer-draft.png'), animations: 'disabled' });
});

test('supplier starts with its required name and can be saved without contact details', async ({ page }) => {
  await page.goto('/suppliers');
  await page.getByRole('button', { name: 'Add supplier', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add supplier', exact: true });
  await expect(dialog.getByLabel('Phone', { exact: true })).toBeHidden();
  await dialog.getByLabel('Name', { exact: true }).fill(`Required only supplier ${Date.now()}`);
  await dialog.getByRole('button', { name: 'Add supplier', exact: true }).click();
  await expect(dialog).toBeHidden();
});
