import { defineConfig } from "@playwright/test";

/**
 * The release smoke test (ROADMAP #27): one full billing round-trip against a
 * running dev server. Run with `npm run test:e2e` — it boots its own dev
 * server on :3210 (or reuses one already running there).
 */
export default defineConfig({
  testDir: "./tests",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3210",
    locale: "en-US",
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
    viewport: { width: 1366, height: 850 },
  },
  webServer: {
    command: "npm run dev -- -p 3210",
    url: "http://localhost:3210",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
