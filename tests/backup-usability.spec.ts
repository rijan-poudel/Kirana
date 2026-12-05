import fs from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("settings shows the automatic snapshot on its first render", async ({ page }, testInfo) => {
  await page.goto("/settings");
  await expect(page.getByRole("list", { name: "Saved backups", exact: true }).getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Latest saved snapshot" })).toBeVisible();
  await expect(page.getByText("Database downloads contain the shop records. Full backups also include bill photos and product images.", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("backups-phone.png") });
});

test("a backup check persists across reloads without replacing the books", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Check backup", exact: true }).first().click();
  const check = page.getByRole("status").filter({ hasText: "Last database check passed" });
  await expect(check).toBeVisible();
  await page.reload();
  await expect(check).toBeVisible();
});

test("checking a saved snapshot marks only the selected row", async ({ page }) => {
  await page.goto("/settings");
  const rows = page.getByRole("list", { name: "Saved backups" }).getByRole("listitem");
  await page.getByRole("button", { name: "Save backup", exact: true }).click();
  await expect(rows.nth(1)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save backup", exact: true })).toBeEnabled();

  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/settings", async (route) => {
    if (route.request().method() === "POST") await gate;
    await route.continue();
  });
  await rows.nth(1).getByRole("button", { name: "Check backup" }).click();
  try {
    await expect(rows.nth(1).getByRole("button", { name: "Checking…" })).toBeDisabled();
    await expect(rows.first().getByRole("button", { name: "Check backup", exact: true })).toBeDisabled();
  } finally {
    release();
  }
  await expect(rows.nth(1).getByRole("button", { name: "Check backup" })).toBeEnabled();
});

test("database and full downloads are valid files and never leave page progress running", async ({ page }) => {
  await page.goto("/settings");
  for (const [name, extension] of [["Download database", ".db"], ["Download full backup", ".kirana"]]) {
    const link = page.getByRole("button", { name, exact: true });
    await expect(link).toHaveAttribute("download", "");
    const downloading = page.waitForEvent("download");
    await link.click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(new RegExp(`${extension.replace(".", "\\.")}$`));
    const bytes = await fs.readFile((await download.path())!);
    if (extension === ".db") expect(bytes.subarray(0, 16).toString()).toBe("SQLite format 3\0");
    else expect(gunzipSync(bytes).includes(Buffer.from("backup-manifest.json"))).toBe(true);
    // The old indicator appeared 150ms after the download and never stopped.
    await page.waitForTimeout(250);
    await expect(page.getByRole("progressbar", { name: "Loading page", exact: true })).toBeHidden();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: "Shop settings", exact: true })).toBeVisible();
  }
  await page.getByRole("link", { name: "Stock", exact: true }).first().locator("svg").click();
  await expect(page.getByRole("heading", { name: "Stock & Inventory", exact: true })).toBeVisible();
});

test("saving a snapshot disables conflicting controls and ignores duplicate clicks", async ({ page }) => {
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  // Wait for React hydration so the duplicate-click handler is attached.
  await page.waitForFunction(() => {
    const save = Array.from(document.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Save backup");
    return Boolean(save && Object.keys(save).some((key) => key.startsWith("__reactFiber$")));
  });
  const verifyResponse = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/settings"));
  await page.getByRole("button", { name: "Check backup", exact: true }).first().click();
  await verifyResponse;
  await expect(page.getByRole("status").filter({ hasText: "Last database check passed" })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  let saves = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.url().includes("/settings")) {
      saves += 1;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await route.continue();
  });
  await page.evaluate(() => {
    const save = Array.from(document.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Save backup");
    save?.click();
    save?.click();
  });
  await expect(page.getByRole("button", { name: "Saving…", exact: true })).toBeDisabled({ timeout: 5000 });
  await expect(page.getByRole("button", { name: "Restore", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download database", exact: true })).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("button", { name: "Save backup", exact: true })).toBeEnabled();
  expect(saves).toBe(1);
});

test("repeated full downloads keep the live shop database available", async ({ page }) => {
  for (let run = 0; run < 3; run += 1) {
    await page.goto("/settings");
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download full backup", exact: true }).click();
    const download = await downloading;
    expect(await download.failure()).toBeNull();
    for (const path of ["/inventory", "/reports", "/khata"]) {
      const response = await page.goto(path);
      expect(response?.status(), `${path} after full backup ${run + 1}`).toBe(200);
      await expect(page.locator("main")).toBeVisible();
    }
  }
});

test("a failed save releases the backup controls", async ({ page }) => {
  await page.goto("/settings");
  await page.route("**/settings", async (route) => {
    if (route.request().method() === "POST") await route.abort("connectionfailed");
    else await route.continue();
  });
  await page.getByRole("button", { name: "Save backup", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save backup", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Restore backup", exact: true })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Shop settings", exact: true })).toBeVisible();
});
