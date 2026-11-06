import { test, expect } from "@playwright/test";

test.describe("Profile Popup & Navbar Execution Verification", () => {
  test("Navbar has no border and the profile popup opens with all controls", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // 1. Verify left store icon exists and links to home
    const leftIcon = page.getByRole("link", { name: /Home/i });
    await expect(leftIcon).toBeVisible();

    // 2. Verify nav items (Khata, Stock, etc.) are visible — Dashboard was
    // folded into Reports and removed from the bar
    const khataLink = page.getByRole("link", { name: /Khata|उधारो/i });
    await expect(khataLink).toBeVisible();

    // 3. Verify top header has no border/outline
    const header = page.locator("header");
    await expect(header).toBeVisible();
    const headerClasses = await header.getAttribute("class");
    expect(headerClasses).toContain("border-0");

    // 4. Verify profile icon button on right
    const profileBtn = page.getByRole("button", { name: /Profile and quick settings/i });
    await expect(profileBtn).toBeVisible();

    // 5. Click profile icon to open popup
    await profileBtn.click();

    // 6. Verify popup content is visible with all the buttons
    // Shop title in popup
    const profile = page.getByRole("dialog");
    await expect(profile.getByRole("heading", { name: /Milan Meat & Grocery|मिलन मासु तथा किराना/i })).toBeVisible();

    // Quick action buttons: Language, Theme, Scan Sound
    await expect(profile.getByRole("button", { name: /Toggle scan sound/i })).toBeVisible();
    await expect(profile.getByRole("button", { name: /Language|भाषा/i })).toBeVisible();
    const themeBtn = profile.getByRole("button", { name: /Toggle theme/i });
    await expect(themeBtn).toBeVisible();

    // Utility actions: Shift, Keyboard Shortcuts, Shop settings
    await expect(page.getByText(/Cashier Shift|सिफ्ट व्यवस्थापन/i).first()).toBeVisible();
    await expect(page.getByText(/Keyboard Shortcuts|किबोर्ड सर्टकटहरू/i).first()).toBeVisible();
    await expect(page.getByText(/Shop settings|पसलको सेटिङ/i).first()).toBeVisible();

    // 7. Click theme toggle inside popup and verify theme toggle works
    await themeBtn.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);

    // 8. Click Language toggle inside popup and verify language switches
    const langBtn = page.getByRole("button", { name: /Language|भाषा/i });
    await langBtn.click();
    await expect(page.locator("html")).toHaveAttribute("lang", "ne");

    // 9. Take screenshot of open popup
    await page.screenshot({
      path: testInfo.outputPath("navbar-profile-popup-desktop.png"),
      animations: "disabled",
    });
  });

  test("Mobile phone: Icon on left, Profile icon on right with full popup", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Store icon
    const leftIcon = page.getByRole("link", { name: /Home/i });
    await expect(leftIcon).toBeVisible();

    // Profile icon
    const profileBtn = page.getByRole("button", { name: /Profile and quick settings/i });
    await expect(profileBtn).toBeVisible();

    // Open popup
    await profileBtn.click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: /Milan Meat & Grocery|मिलन मासु तथा किराना/i })).toBeVisible();

    await page.screenshot({
      path: testInfo.outputPath("navbar-profile-popup-phone.png"),
      animations: "disabled",
    });
  });
});
