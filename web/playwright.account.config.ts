import { lyrolabPlaywright } from "@lyrolab/frontend-shared/playwright"
import { defineConfig } from "@playwright/test"

const DEVICES = "**/devices.spec.ts"

// The website and our real server together (e2e/account/). Each worker starts
// its own of both, so this is apart from the quick tests of playwright.config.ts.
export default defineConfig(lyrolabPlaywright, {
  testDir: "./e2e/account",
  outputDir: "./test-results/account",
  globalSetup: "./e2e/account/bench/globalSetup.ts",
  // A second try tells a slow computer from a fault. The trace of the first
  // failure stays, and the report calls the test flaky.
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    locale: "fr-FR",
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
  },
  projects: [
    // Two phones and our server: no page, so once is enough.
    { name: "devices", testMatch: DEVICES, dependencies: [] },
    { name: "chromium", testIgnore: DEVICES, dependencies: [] },
    ...(["firefox", "webkit"] as const).map((name) => ({
      name,
      testIgnore: DEVICES,
      use: { browserName: name },
    })),
  ],
})
