import { expect, test } from "@playwright/test";

// This mode seeds two fictional customers in the disposable E2E database.
test.skip(process.env.KIRANA_E2E_WHATSAPP !== "1", "Requires the isolated WhatsApp test fixtures");

test("both Khata reminders keep the full number and refuse an incomplete one", async ({ context, page }) => {
  await context.route("https://wa.me/**", (route) => route.abort());
  await page.addInitScript(() => {
    window.open = (url) => {
      document.documentElement.dataset.whatsappLink = String(url);
      return null;
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/khata");

  const validName = "WhatsApp recipient fixture";
  const incompleteName = "WhatsApp incomplete fixture";
  const accounts = page.getByRole("list", { name: "Customer accounts" });
  const valid = accounts.getByRole("listitem").filter({ hasText: validName });
  const incomplete = accounts.getByRole("listitem").filter({ hasText: incompleteName });
  const html = page.locator("html");
  const linkAttribute = "data-whatsapp-link";

  const openMenuReminder = async (name: string) => {
    await page.getByRole("button", { name: `More actions for ${name}`, exact: true }).click();
    await page.getByRole("menuitem", { name: "WhatsApp Balance Reminder", exact: true }).click();
  };

  await openMenuReminder(validName);
  await expect(html).toHaveAttribute(linkAttribute, /^https:\/\/wa\.me\/9779800000042\?text=/);
  const reminderUrl = new URL((await html.getAttribute(linkAttribute))!);
  expect(reminderUrl.searchParams.get("text")).toContain(validName);

  await html.evaluate((element, attribute) => element.removeAttribute(attribute), linkAttribute);
  await openMenuReminder(incompleteName);
  await expect(page.getByText("Invalid phone number", { exact: true })).toBeVisible();
  expect(await html.getAttribute(linkAttribute)).toBeNull();

  await valid.getByRole("button", { name: `View account for ${validName}`, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("+९७7 98००००००4२", { exact: true })).toBeVisible();
  await dialog.getByText("Statement tools", { exact: true }).click();
  await dialog.getByRole("button", { name: "Send WhatsApp" }).click();
  await expect(html).toHaveAttribute(linkAttribute, reminderUrl.href);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await html.evaluate((element, attribute) => element.removeAttribute(attribute), linkAttribute);
  await incomplete.getByRole("button", { name: `View account for ${incompleteName}`, exact: true }).click();
  await dialog.getByText("Statement tools", { exact: true }).click();
  await dialog.getByRole("button", { name: "Send WhatsApp" }).click();
  await expect(page.getByText("Invalid phone number", { exact: true }).last()).toBeVisible();
  expect(await html.getAttribute(linkAttribute)).toBeNull();
});
