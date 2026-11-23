import { test, expect } from '@playwright/test';

for (const width of [320, 838, 1366]) {
  test(`checkout reveals optional controls only when needed at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 828 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Add one Dozen of Eggs', exact: true }).click();
    if (width < 768) await page.getByRole('button', { name: /^Current Bill/ }).click();
    await page.getByRole('button', { name: 'Proceed to Payment', exact: true }).click();
    const paymentMethods = page.getByRole('radiogroup', { name: 'Payment Method', exact: true });
    const cashMethod = paymentMethods.getByRole('radio', { name: 'Cash', exact: true });
    const splitMethod = paymentMethods.getByRole('radio', { name: 'Split', exact: true });
    await cashMethod.focus();
    await cashMethod.press('End');
    await expect(splitMethod).toBeFocused();
    await expect(splitMethod).toBeChecked();
    await splitMethod.press('Home');
    await expect(cashMethod).toBeFocused();
    await expect(cashMethod).toBeChecked();
    await expect(page.getByRole('textbox', { name: 'Cash received', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clear cash amount', exact: true })).toBeHidden();
    await expect(page.getByRole('combobox', { name: 'Pick a customer', exact: true })).toBeHidden();
    const cash = page.getByRole('textbox', { name: 'Cash received', exact: true });
    await expect(cash).toHaveCSS('font-size', '24px');
    const feedback = page.getByTestId('cash-payment-feedback');
    const initialInput = await cash.boundingBox();
    const initialFeedback = await feedback.boundingBox();
    await cash.fill('500');
    await expect(feedback).toContainText('Change to return');
    await expect(feedback).toContainText('308.00');
    expect((await cash.boundingBox())!.y).toBe(initialInput!.y);
    expect((await feedback.boundingBox())!.height).toBe(initialFeedback!.height);
    await page.getByRole('button', { name: 'Exact', exact: true }).click();
    await expect(feedback).toContainText('Cash matches bill');
    await page.getByText('Number pad', { exact: true }).click();
    await expect(page.getByRole('button', { name: 'Clear cash amount', exact: true })).toBeVisible();
    await page.getByText('Number pad', { exact: true }).click();
    await page.getByRole('radio', { name: 'Udharo', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Pick a customer', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Complete Sale/ })).toBeDisabled();
    await page.getByRole('radio', { name: 'Cash', exact: true }).click();
    await page.getByRole('button', { name: 'Exact', exact: true }).click();
    const complete = page.getByRole('button', { name: /Complete Sale/ });
    await expect(complete).toBeEnabled();
    expect((await complete.boundingBox())!.y + (await complete.boundingBox())!.height).toBeLessThanOrEqual(828);
    await page.screenshot({ path: info.outputPath(`payment-${width}.png`), animations: 'disabled' });
  });
}

test('sale confirmation prioritizes the next sale and keeps printing available', async ({ page }, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add one Dozen of Eggs', exact: true }).click();
  await page.getByRole('button', { name: 'Proceed to Payment', exact: true }).click();
  await page.getByRole('textbox', { name: 'Cash received', exact: true }).fill('500');
  await page.getByRole('button', { name: /Complete Sale/ }).click();
  await expect(page.getByTestId('sale-payment-result')).toContainText('Change to return:');
  await expect(page.getByTestId('sale-payment-result')).toContainText('308.00');
  await expect(page.getByRole('heading', { name: 'Sale Completed!', exact: true })).toBeVisible();
  const next = page.getByRole('button', { name: 'New Sale', exact: true });
  const print = page.getByRole('button', { name: 'Print Receipt', exact: true });
  expect((await next.boundingBox())!.y).toBeLessThan((await print.boundingBox())!.y);
  await page.screenshot({ path: info.outputPath('cash-completed.png'), animations: 'disabled' });
  await next.click();
  await expect(page.getByRole('textbox', { name: 'Search products by name or barcode', exact: true })).toBeVisible();
});
