import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:4184";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./e2e",
  // The local server holds one active invitation, just like the app.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? [["line"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL, locale: "en-GB", timezoneId: "Europe/London",
    trace: "retain-on-failure", screenshot: "only-on-failure",
    serviceWorkers: "block",
  },
  webServer: {
    command: "remix vite:build --config e2e/vite.config.ts && remix-serve .e2e-build/server/index.js",
    url: baseURL + "/invite",
    reuseExistingServer: false,
    timeout: 120000,
    env: { HOST: "127.0.0.1", PORT: "4184", NODE_ENV: "production", BLOB_READ_WRITE_TOKEN: "local-test-only" },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "iphone", use: { ...devices["iPhone 13"] }, grep: /@touch/ },
  ],
});
