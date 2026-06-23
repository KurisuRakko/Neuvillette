import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./apps/web/test/smoke",
  timeout: 30_000,
  retries: 1,
  use: {
    baseURL: process.env.APP_BASE_URL || "http://localhost:8787",
    trace: "on-first-retry",
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm start",
    url: "http://localhost:8787/api/session",
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
    env: {
      NODE_ENV: "development",
      DEV_AUTH_ENABLED: "true",
      SESSION_SECRET: "smoke-test-secret-do-not-use-in-production",
      APP_BASE_URL: "http://localhost:8787",
      PROXY_SECURITY_BLOCKED_HOSTS: "blocked.test,*.cult.test",
    },
  },
});
