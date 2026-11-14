import axe from "axe-core";
import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function audit(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter(
        (animation) =>
          animation.effect?.getComputedTiming().iterations !== Infinity,
      )
      .every((animation) => animation.playState !== "running"),
  );
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const engine = (window as unknown as { axe: typeof axe }).axe;
    const result = await engine.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    return result.violations.map((issue) => ({
      id: issue.id,
      impact: issue.impact,
      elements: issue.nodes.map((node) => ({
        target: node.target,
        reason: node.failureSummary,
      })),
    }));
  });
  expect(violations).toEqual([]);
}

for (const theme of ["light", "dark"] as const) {
  for (const width of [390, 1366]) {
    test(`shared screens and product entry remain accessible in ${theme} at ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.addInitScript(
        (value) => localStorage.setItem("theme", value),
        theme,
      );
      await page.setViewportSize({ width, height: 844 });
      for (const route of [
        "/",
        "/inventory",
        "/count",
        "/reports",
        "/closing",
        "/settings",
      ]) {
        await test.step(route, async () => {
          await page.goto(route);
          await page.waitForLoadState("networkidle");
          await audit(page);
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          ).toBe(true);
        });
      }
      await page.goto("/");
      await page.getByRole("button", { name: "Add one kg of Rice (Mansuli)", exact: true }).click();
      if (width < 768) await page.getByRole("button", { name: /^Current Bill/ }).click();
      await expect(page.getByRole("combobox", { name: "Selling unit for Rice (Mansuli)", exact: true })).toHaveValue("kg");
      await audit(page);
      if (width >= 768) {
        await page.getByRole("button", { name: /Proceed to Payment/ }).hover();
        await audit(page);
      }
      await page.locator("#pos-discount-toggle").click();
      await page.getByRole("button", { name: "-5%", exact: true }).click();
      await audit(page);
      await page.goto("/inventory");
      await page
        .getByRole("button", { name: "Add product", exact: true })
        .click();
      await page
        .getByRole("menuitem", { name: "One product", exact: true })
        .click();
      await expect(
        page.getByRole("dialog", { name: "Add New Product", exact: true }),
      ).toBeVisible();
      await audit(page);
      await page.screenshot({
        path: testInfo.outputPath(`product-polish-${theme}-${width}.png`),
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name: "Add New Product", exact: true })).toBeHidden();
      await page.keyboard.press("Control+k");
      const navigation = page.getByRole("dialog", { name: "Jump to a screen", exact: true });
      await expect(navigation).toBeVisible();
      await audit(page);
      await page.keyboard.press("ArrowDown");
      await audit(page);
      await page.keyboard.press("Escape");
      await expect(navigation).toBeHidden();
    });
  }
  test(`missing-page recovery is clear and usable in ${theme} mode`, async ({
    page,
  }) => {
    await page.addInitScript(
      (value) => localStorage.setItem("theme", value),
      theme,
    );
    await page.setViewportSize({ width: 320, height: 640 });
    const response = await page.goto("/missing-shop-screen");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "Page not found", exact: true }),
    ).toBeVisible();
    const counter = page.getByRole("link", {
      name: "Go to Counter",
      exact: true,
    });
    await counter.focus();
    await expect(counter).toBeFocused();
    await audit(page);
    await counter.press("Enter");
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole("heading", { name: "Counter", exact: true }),
    ).toBeAttached();
  });
}

test("reduced-motion preference keeps shared dialogs steady", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  await page
    .getByRole("menuitem", { name: "One product", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Add New Product",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  const motion = await dialog.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      animation: parseFloat(style.animationDuration) * 1000,
      transition: parseFloat(style.transitionDuration) * 1000,
    };
  });
  expect(motion.animation).toBeLessThanOrEqual(1);
  expect(motion.transition).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
