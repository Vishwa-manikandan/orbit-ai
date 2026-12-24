import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a production build, the real Convex functions on a
 * local deployment, and local stand-ins for Google and the language model.
 *
 * Required once per machine:
 *   npx playwright install chromium
 */
const port = process.env.PLAYWRIGHT_PORT ?? "3077";
const baseURL = `http://localhost:${port}`;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",

  // Every spec file signs up its own account, so files can run side by side.
  workers: 2,
  forbidOnly: isCI,
  timeout: 60_000,
  expect: { timeout: 10_000 },

  outputDir: "test-results",
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],

  use: {
    baseURL,
    actionTimeout: 10_000,
    timezoneId: "Europe/Berlin",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    // Optional: a Chrome that is already installed.
    channel: process.env.PLAYWRIGHT_CHANNEL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE },
  },

  projects: [
    {
      name: "desktop",
      testIgnore: "model.spec.ts",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    { name: "phone", testIgnore: "model.spec.ts", use: { ...devices["Pixel 7"] } },
    {
      // Switches the server to a language model, so it has to run on its own.
      name: "model",
      testMatch: "model.spec.ts",
      dependencies: ["desktop", "phone"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],

  webServer: [
    { command: "node tests/fixtures/fake-google.mjs", url: "http://127.0.0.1:4600/__sent" },
    { command: "node tests/fixtures/mock-llm-server.mjs", port: 4599 },
    {
      // Writes .env.local, which the build below reads.
      command: "npx convex dev --tail-logs disable",
      wait: { stderr: /functions ready/ },
      timeout: 120_000,
      gracefulShutdown: { signal: "SIGINT", timeout: 5_000 },
    },
    {
      command: `npx next build && npx next start -p ${port}`,
      url: baseURL,
      timeout: 180_000,
    },
  ],
});
