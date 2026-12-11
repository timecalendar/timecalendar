import { describe, expect, it } from "vitest"
import { isValidCalendarToken } from "./calendarToken"

describe("isValidCalendarToken", () => {
  it("accepts valid calendar tokens", () => {
    expect(isValidCalendarToken("V1StGXR8_Z5jdHi6B-myT")).toBe(true)
    expect(isValidCalendarToken("abcdef")).toBe(true)
  })

  it("rejects empty, short, or malformed values", () => {
    expect(isValidCalendarToken("")).toBe(false)
    expect(isValidCalendarToken("abc")).toBe(false)
    expect(isValidCalendarToken("https://timecalendar.app/c/abcdef123")).toBe(
      false,
    )
    expect(isValidCalendarToken("../secret")).toBe(false)
    expect(isValidCalendarToken("token with spaces")).toBe(false)
  })
})
