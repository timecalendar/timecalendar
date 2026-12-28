import { lyrolabPlaywright } from "@lyrolab/frontend-shared/playwright"
import { defineConfig } from "@playwright/test"

const BACKEND_PORT = 4199
const APP_PORT = 4198
const BASE_URL = `http://127.0.0.1:${APP_PORT}`

// The shared preset owns the CI defaults (retries, reporters, trace,
// screenshots, timezone). This site has no sign-in setup project, so the
// chromium project drops the preset's `setup` dependency. Firefox and WebKit
// run what each browser does its own way: keeping the student's data, the focus
// of a date, the form that repeats an event, and a download that failed.
export default defineConfig(lyrolabPlaywright, {
  testDir: "./e2e",
  // They need our real server: playwright.account.config.ts.
  testIgnore: "**/e2e/account/**",
  use: {
    baseURL: BASE_URL,
    locale: "fr-FR",
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? {
          launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
          },
        }
      : {}),
  },
  projects: [
    {
      name: "chromium",
      use: { viewport: { width: 1440, height: 900 } },
      dependencies: [],
    },
    ...(["firefox", "webkit"] as const).map((name) => ({
      name,
      testMatch: [
        "workspace-storage.spec.ts",
        "account-storage.spec.ts",
        "fields.spec.ts",
        "repeat-form.spec.ts",
        "without-network.spec.ts",
      ],
      use: {
        browserName: name,
        viewport: { width: 1440, height: 900 },
        launchOptions: {},
      },
    })),
  ],
  webServer: [
    {
      command: `PORT=${BACKEND_PORT} exec node e2e/mock-backend.ts`,
      url: `http://127.0.0.1:${BACKEND_PORT}/health`,
      reuseExistingServer: false,
      timeout: 15_000,
    },
    {
      command: `PORT=${APP_PORT} HOST=127.0.0.1 NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:${BACKEND_PORT} NEXT_PUBLIC_FRONTEND_URL=${BASE_URL} exec node .output/server/index.mjs`,
      url: `${BASE_URL}/`,
      reuseExistingServer: false,
      timeout: 20_000,
    },
  ],
})
