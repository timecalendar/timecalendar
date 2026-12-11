import { defineConfig, devices } from "@playwright/test"

const BACKEND_PORT = 4199
const APP_PORT = 4198
const BASE_URL = `http://127.0.0.1:${APP_PORT}`

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: BASE_URL,
    locale: "fr-FR",
    trace: "on-first-retry",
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
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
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
