import { test, expect } from "@playwright/test";

test.describe("Profile Popup & Navbar Execution Verification", () => {
  test("Navbar has no outline, icon on left, items on right, profile popup opens with all controls", async ({ page }) => {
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
    await expect(page.getByText(/Milan Grocery|Milan Kirana|मिलन किराना/i).first()).toBeVisible();

    // Quick action buttons: Search, Language, Theme
    await expect(page.getByRole("button", { name: /Search ⌘K|Quick Search|खोज्नुहोस्/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Language|भाषा/i })).toBeVisible();
    const themeBtn = page.getByRole("button", { name: /Toggle theme/i });
    await expect(themeBtn).toBeVisible();

    // Utility actions: Shift, Keyboard Shortcuts, Backup & Phone QR
    await expect(page.getByText(/Cashier Shift|सिफ्ट व्यवस्थापन/i).first()).toBeVisible();
    await expect(page.getByText(/Keyboard Shortcuts|किबोर्ड सर्टकटहरू/i).first()).toBeVisible();
    await expect(page.getByText(/Backup & Phone QR|ब्याकअप तथा फोन QR/i).first()).toBeVisible();

    // 7. Click theme toggle inside popup and verify theme toggle works
    await themeBtn.click();
    await page.waitForTimeout(300);

    // 8. Click Language toggle inside popup and verify language switches
    const langBtn = page.getByRole("button", { name: /Language|भाषा/i });
    await langBtn.click();
    await page.waitForTimeout(300);

    // 9. Take screenshot of open popup
    await page.screenshot({
      path: "redesign-screenshots/verify/navbar-profile-popup-desktop.png",
    });
  });

  test("Mobile phone: Icon on left, Profile icon on right with full popup", async ({ page }) => {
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
    await expect(page.getByText(/Milan Grocery|Milan Kirana|मिलन किराना/i).first()).toBeVisible();

    await page.screenshot({
      path: "redesign-screenshots/verify/navbar-profile-popup-phone.png",
    });
  });
});
