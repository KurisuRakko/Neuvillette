import { defineConfig, devices } from "@playwright/test";

const smokeBaseURL = process.env.APP_BASE_URL || "http://localhost:8787";
const smokeBase = new URL(smokeBaseURL);
const smokePort =
  smokeBase.port || (smokeBase.protocol === "https:" ? "443" : "80");

export default defineConfig({
  testDir: "./apps/web/test/smoke",
  timeout: 30_000,
  retries: 1,
  use: {
    baseURL: smokeBaseURL,
    trace: "on-first-retry",
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
    },
  ],
  webServer: {
    command: "pnpm start",
    url: `${smokeBaseURL.replace(/\/$/, "")}/api/session`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
    env: {
      NODE_ENV: "development",
      DEV_AUTH_ENABLED: "true",
      SESSION_SECRET: "smoke-test-secret-do-not-use-in-production",
      HOST: smokeBase.hostname,
      PORT: smokePort,
      APP_BASE_URL: smokeBaseURL,
      PROXY_SECURITY_BLOCKED_HOSTS: "blocked.test,*.cult.test",
    },
  },
});
