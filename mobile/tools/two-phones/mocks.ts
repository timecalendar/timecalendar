// The native parts of the app, for each test file of this folder: loaded by jest.config.js.
const mockApi = process.env.API_URL ?? ""
const mockIssuer = `http://localhost:${process.env.TIMECALENDAR_KEYCLOAK_PORT ?? "37293"}/realms/timecalendar`

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)
jest.mock("@/api/config", () => ({ getApiBaseUrl: () => mockApi }))
jest.mock("@/features/account/data/session/login-settings", () => ({
  getIssuer: () => mockIssuer,
}))

export {}
