import { defineConfig } from "@playwright/test";

/**
 * Playwright Configuration for Milan Grocery POS
 * Runs against a dedicated dev server on port 3310.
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
    baseURL: "http://localhost:3310",
    locale: "en-US",
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
    viewport: { width: 1366, height: 850 },
  },
  webServer: {
    command: "npm run dev -- -p 3310",
    url: "http://localhost:3310",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
