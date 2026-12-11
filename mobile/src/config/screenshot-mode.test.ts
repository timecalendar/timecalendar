import { remove, setString, STORAGE_KEYS } from "@/storage"

import {
  getScreenshotClockOverride,
  isScreenshotDemoActive,
  setScreenshotClockOverride,
} from "./screenshot-mode"

let mockDevVariant = true
jest.mock("./variant", () => ({
  isDevVariant: () => mockDevVariant,
}))

beforeEach(() => {
  mockDevVariant = true
  remove(STORAGE_KEYS.devScreenshotNowIso)
})

describe("screenshot-mode", () => {
  it("round-trips a valid ISO timestamp in dev builds", () => {
    expect(getScreenshotClockOverride()).toBeUndefined()
    expect(isScreenshotDemoActive()).toBe(false)

    setScreenshotClockOverride("2026-10-14T07:41:00.000Z")
    expect(getScreenshotClockOverride()?.toISOString()).toBe(
      "2026-10-14T07:41:00.000Z",
    )
    expect(isScreenshotDemoActive()).toBe(true)

    setScreenshotClockOverride(null)
    expect(getScreenshotClockOverride()).toBeUndefined()
    expect(isScreenshotDemoActive()).toBe(false)
  })

  it("ignores invalid stored timestamps and rejects invalid writes", () => {
    setString(STORAGE_KEYS.devScreenshotNowIso, "not-a-date")
    expect(getScreenshotClockOverride()).toBeUndefined()
    expect(() => setScreenshotClockOverride("not-a-date")).toThrow(RangeError)
  })

  it("stays completely inert outside the development variant", () => {
    setScreenshotClockOverride("2026-10-14T07:41:00.000Z")
    mockDevVariant = false
    expect(getScreenshotClockOverride()).toBeUndefined()
    expect(isScreenshotDemoActive()).toBe(false)

    setScreenshotClockOverride(null)
    mockDevVariant = true
    expect(getScreenshotClockOverride()?.toISOString()).toBe(
      "2026-10-14T07:41:00.000Z",
    )
  })
})
