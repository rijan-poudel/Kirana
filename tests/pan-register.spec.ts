import { expect, test } from "@playwright/test";

test("register filters stay separate from full-period exports", async ({ page }) => {
  await page.goto("/reports/register?from=2026-04-01&to=2026-04-15&bill=missing-bill&status=cancelled");
  await expect(page.getByText("No bills match these dates and filters.")).toBeVisible();
  await expect(page.getByRole("link", { name: "CSV", exact: true })).toHaveAttribute("href", "/api/export?kind=pan-register&from=2026-04-01&to=2026-04-15");
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page.getByLabel("Bill number")).toHaveValue("");
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("all");
  await expect(page.getByLabel("From (AD)")).toHaveValue("2026-04-01");
  await page.getByLabel("To (AD)").fill("2026-03-31");
  await page.getByRole("button", { name: "Show bills" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose a valid date range" })).toBeVisible();
  await expect(page.getByRole("link", { name: "CSV", exact: true })).toHaveCount(0);
});

test("returns keep the selected reporting dates in navigation and download", async ({ page }) => {
  await page.goto("/reports/register?from=2020-03-01&to=2020-03-10");
  await page.getByRole("link", { name: "View sales returns for this period" }).click();
  await expect(page.getByLabel("Return date from (AD)")).toHaveValue("2020-03-01");
  await expect(page.getByText("No returns recorded in this period.")).toBeVisible();
  const link = page.getByRole("link", { name: "Download returns CSV" });
  await expect(link).toHaveAttribute("href", "/api/export?kind=sales-returns&from=2020-03-01&to=2020-03-10");
  await page.getByRole("link", { name: "PAN sales register" }).click();
  await expect(page.getByLabel("To (AD)")).toHaveValue("2020-03-10");
});
