import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests for the dashboard SPA. These drive the real app in a browser and
 * require a running backend (GraphQL server on :4000) and a seeded test
 * account — see e2e/README.md.
 *
 * Override target/credentials with E2E_BASE_URL / E2E_EMAIL / E2E_PASSWORD.
 */
const PORT = 5173;
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Start the Vite dev server if one isn't already running. The backend must be
  // started separately (it needs a database + seed).
  webServer: {
    command: "pnpm dev",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
