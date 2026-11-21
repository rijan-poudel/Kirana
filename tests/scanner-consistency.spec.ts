import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function mockUnavailableCamera(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { cameraStarts: number };
    state.cameraStarts = 0;
    Object.defineProperty(window, "BarcodeDetector", {
      configurable: true,
      value: class {
        async detect() {
          return [];
        }
        static async getSupportedFormats() {
          return ["ean_13"];
        }
      },
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        state.cameraStarts += 1;
        throw new DOMException("Permission denied for test", "NotAllowedError");
      },
    });
  });
}

async function submitBarcode(page: Page, code = "9800000000017") {
  await page
    .getByRole("textbox", { name: "Barcode number", exact: true })
    .fill(code);
  await page.getByRole("button", { name: "Scan", exact: true }).click();
}

for (const theme of ["light"] as const) {
  for (const width of [390, 1366]) {
    test(`scanner matches the ${theme} site theme at ${width}px`, async ({
      page,
    }, testInfo) => {
      await mockUnavailableCamera(page);
      await page.addInitScript(
        (value) => localStorage.setItem("theme", value),
        theme,
      );
      await page.setViewportSize({ width, height: 844 });
      let sends = 0;
      await page.route("**/api/remote-scan", async (route) => {
        sends += 1;
        await route.fulfill({ json: { ok: true } });
      });
      await page.goto("/scan");
      await expect(
        page.getByText("Camera access is blocked.", { exact: false }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Mute scan sound", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Price check only", exact: true })
        .click();
      await submitBarcode(page);
      const result = page.getByRole("region", {
        name: "Scan result",
        exact: true,
      });
      await expect(
        result.getByRole("heading", { name: "Salt (1kg Packet)", exact: true }),
      ).toBeVisible();
      await expect(result).toContainText("Rs. 816.00");
      await expect(result).toContainText("/ Carton");
      await expect(result).toContainText("Price check only");
      expect(sends).toBe(0);
      const themed = await result.evaluate((node) => {
        const style = getComputedStyle(document.documentElement);
        const expected = document.createElement("span");
        expected.style.backgroundColor = style.getPropertyValue("--surface");
        document.body.append(expected);
        const surface = getComputedStyle(expected).backgroundColor;
        expected.remove();
        return {
          actual: getComputedStyle(node.firstElementChild!).backgroundColor,
          surface,
        };
      });
      expect(themed.actual).toBe(themed.surface);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await result.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: testInfo.outputPath(`scanner-${theme}-${width}.png`),
        animations: "disabled",
      });
      await page
        .getByRole("button", {
          name: "Profile and quick settings",
          exact: true,
        })
        .click();
      await expect(page.getByRole("button", { name: "Toggle theme", exact: true })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(
        result.getByRole("heading", { name: "Salt (1kg Packet)", exact: true }),
      ).toBeVisible();
    });
  }
}

test("scanner controls do not restart the camera and retry is explicit", async ({
  page,
}) => {
  await mockUnavailableCamera(page);
  await page.goto("/scan");
  await expect(
    page.getByRole("button", { name: "Try camera again", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { cameraStarts: number }).cameraStarts,
      ),
    )
    .toBe(1);
  await page
    .getByRole("button", { name: "Mute scan sound", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Price check only", exact: true })
    .click();
  await submitBarcode(page);
  expect(
    await page.evaluate(
      () => (window as unknown as { cameraStarts: number }).cameraStarts,
    ),
  ).toBe(1);
  await page
    .getByRole("button", { name: "Try camera again", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { cameraStarts: number }).cameraStarts,
      ),
    )
    .toBe(2);
});

for (const sent of [true, false]) {
  test(`scanner reports ${sent ? "accepted" : "failed"} delivery accurately`, async ({
    page,
  }) => {
    await mockUnavailableCamera(page);
    await page.route("**/api/remote-scan", (route) =>
      route.fulfill({ status: sent ? 200 : 503, json: { ok: sent } }),
    );
    await page.goto("/scan");
    await page
      .getByRole("button", { name: "Mute scan sound", exact: true })
      .click();
    await submitBarcode(page);
    const result = page.getByRole("region", {
      name: "Scan result",
      exact: true,
    });
    await expect(
      result.getByText(sent ? "Sent to counter" : "Not sent", { exact: true }),
    ).toBeVisible();
    const history = page.getByRole("list", {
      name: "Scan history",
      exact: true,
    });
    await expect(history.getByRole("listitem")).toHaveCount(1);
    await expect(history).toContainText(sent ? "Sent to counter" : "Not sent");
    if (!sent)
      await expect(result.getByRole("alert")).toContainText(
        "This scan was not sent.",
      );
  });
}

test("a late delivery response does not overwrite a newer price check", async ({
  page,
}) => {
  await mockUnavailableCamera(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/remote-scan", async (route) => {
    await held;
    await route.fulfill({ status: 503, json: { ok: false } });
  });
  await page.goto("/scan");
  await page
    .getByRole("button", { name: "Mute scan sound", exact: true })
    .click();
  await submitBarcode(page);
  const result = page.getByRole("region", { name: "Scan result", exact: true });
  await expect(result).toContainText("Sending…");
  await page
    .getByRole("button", { name: "Price check only", exact: true })
    .click();
  await submitBarcode(page, "9999999999999");
  release();
  await expect(result).toContainText("Product not found");
  await expect(result).toContainText("Price check only");
  await expect(result.getByRole("alert")).toHaveCount(0);
  const rows = page
    .getByRole("list", { name: "Scan history", exact: true })
    .getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("9999999999999");
  await expect(rows.last()).toContainText("Not sent");
});

for (const theme of ["light"] as const) {
  test(`minimized counter scanner matches the ${theme} site theme`, async ({
    page,
  }) => {
    await mockUnavailableCamera(page);
    await page.addInitScript(
      (value) => localStorage.setItem("theme", value),
      theme,
    );
    await page.goto("/");
    await page
      .getByRole("button", { name: "Scan barcode", exact: true })
      .click();
    const scanner = page.getByRole("dialog", {
      name: "Barcode scanner",
      exact: true,
    });
    await scanner
      .getByRole("button", { name: "Minimize scanner", exact: true })
      .click();
    await expect(
      scanner.getByRole("button", { name: "Expand scanner", exact: true }),
    ).toBeVisible();
    await expect.poll(async () => (await scanner.boundingBox())!.width).toBeLessThanOrEqual(50);
    await expect(scanner.getByRole("textbox")).toHaveCount(0);
    const matches = await scanner.evaluate((node) => {
      const probe = document.createElement("div");
      probe.style.backgroundColor = getComputedStyle(
        document.documentElement,
      ).getPropertyValue("--surface");
      document.body.append(probe);
      const expected = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return getComputedStyle(node).backgroundColor === expected;
    });
    expect(matches).toBe(true);
  });
}
