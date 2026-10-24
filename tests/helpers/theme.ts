import type { Page } from "@playwright/test";

/**
 * Switch light/dark through the profile popover — the navbar redesign moved
 * the theme toggle inside it, so it is not reachable while the popover is
 * closed. Clicks the toggle only when needed, waits for the <html> class to
 * actually flip (deterministic, no double-toggle races), then closes the
 * popover so screenshots are unobstructed. Retries once: under dev-server
 * load the popover can still be animating when the first click lands.
 */
export async function setTheme(page: Page, theme: "dark" | "light"): Promise<void> {
  const wantDark = theme === "dark";

  for (let attempt = 0; attempt < 2; attempt++) {
    const isDark = await page.evaluate(() =>
      document.documentElement.classList.contains("dark")
    );
    if (wantDark === isDark) return;

    await page.getByRole("button", { name: /Profile and quick settings/i }).click();
    const themeBtn = page.getByRole("button", { name: /Toggle theme/i });
    await themeBtn.waitFor({ state: "visible" });
    await themeBtn.click();
    try {
      await page.waitForFunction(
        (want) => document.documentElement.classList.contains("dark") === want,
        wantDark,
        { timeout: 10_000 }
      );
    } catch {
      continue; // retry the whole toggle once
    }
    // Close the popover so screenshots are unobstructed
    if (await page.getByRole("button", { name: /Profile and quick settings/i }).isVisible()) {
      await page.keyboard.press("Escape");
    }
    // Let the theme transition settle before screenshots
    await page.waitForTimeout(300);
    return;
  }
  throw new Error(`setTheme(${theme}): html.dark class never reached the wanted state`);
}
