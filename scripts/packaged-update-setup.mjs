/** Complete onboarding only in the disposable upgrade-test installation.
 * @param {import('@playwright/test').Page} page
 */
export async function prepareUpgradeShop(page) {
  const setup = page.getByRole('region', { name: 'Shop setup', exact: true });
  if (!await setup.isVisible()) return false;
  await setup.getByRole('textbox', { name: 'Company / shop name', exact: true }).fill('Release upgrade verification');
  await setup.getByRole('button', { name: 'Continue', exact: true }).click();
  await setup.getByRole('button', { name: 'Continue', exact: true }).click();
  await setup.getByRole('button', { name: 'Finish setup', exact: true }).click();
  await page.getByRole('heading', { name: 'Your shop is ready!', exact: true }).waitFor({ state: 'visible' });
  const counter = page.getByRole('button', { name: 'Open counter', exact: true });
  await counter.click();
  await counter.waitFor({ state: 'hidden' });
  return true;
}
