// Proves the runtime variant gate (ADR 030) reads
// `Constants.expoConfig.extra.appVariant` and treats ONLY "development" as the dev
// variant. The expo-constants module is mocked so each branch — the e2e dev
// variant, the production variant, and a missing/undefined extra — is asserted
// without a real resolved manifest.
import Constants from "expo-constants"

import { isDevVariant, isPerfVariant } from "./variant"

jest.mock("expo-constants", () => ({ expoConfig: { extra: {} } }))

const mockConstants = Constants as unknown as {
  expoConfig: { extra: Record<string, unknown> } | null
}

describe("isDevVariant", () => {
  it("is true when the resolved manifest's appVariant is development", () => {
    mockConstants.expoConfig = { extra: { appVariant: "development" } }
    expect(isDevVariant()).toBe(true)
  })

  it("is false when the resolved manifest's appVariant is production", () => {
    mockConstants.expoConfig = { extra: { appVariant: "production" } }
    expect(isDevVariant()).toBe(false)
  })

  it("is false when appVariant is absent (fails closed to non-dev)", () => {
    mockConstants.expoConfig = { extra: {} }
    expect(isDevVariant()).toBe(false)

    mockConstants.expoConfig = null
    expect(isDevVariant()).toBe(false)
  })
})

describe("isPerfVariant", () => {
  it("is true only when the resolved manifest flags the perf build", () => {
    mockConstants.expoConfig = {
      extra: { appVariant: "development", perfVariant: true },
    }
    expect(isPerfVariant()).toBe(true)
  })

  it("is false for development, production, and a missing extra", () => {
    mockConstants.expoConfig = {
      extra: { appVariant: "development", perfVariant: false },
    }
    expect(isPerfVariant()).toBe(false)

    mockConstants.expoConfig = { extra: { appVariant: "production" } }
    expect(isPerfVariant()).toBe(false)

    mockConstants.expoConfig = null
    expect(isPerfVariant()).toBe(false)
  })
})
