import { defineConfig } from "@playwright/test";
const port = process.env.KIRANA_E2E_PORT ?? "3317";

/**
 * Playwright Configuration for Milan Grocery POS
 * Runs against a dedicated isolated server on port 3317.
 */
export default defineConfig({
  testDir: "./tests",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  retries: 0,
  // The single dev-server process serializes on-demand route compiles;
  // the default worker count (cores/2) starves it and trips 60s goto
  // timeouts while the machine is under normal desktop load.
  workers: 2,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: "en-US",
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
    viewport: { width: 1366, height: 850 },
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
