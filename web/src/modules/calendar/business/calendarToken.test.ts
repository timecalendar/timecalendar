import { describe, expect, it } from "vitest"
import { extractCalendarToken } from "./calendarToken"

describe("extractCalendarToken", () => {
  it("reads raw tokens and share links", () => {
    expect(extractCalendarToken("V1StGXR8_Z5jdHi6B-myT")).toBe(
      "V1StGXR8_Z5jdHi6B-myT",
    )
    expect(
      extractCalendarToken("https://timecalendar.app/c/V1StGXR8_Z5jdHi6B-myT"),
    ).toBe("V1StGXR8_Z5jdHi6B-myT")
    expect(extractCalendarToken("  /c/abcdef123/  ")).toBe("abcdef123")
    expect(extractCalendarToken("timecalendar.app/c/abcdef123?utm=x")).toBe(
      "abcdef123",
    )
    expect(extractCalendarToken("https://example.com/c/abcdef123#top")).toBe(
      "abcdef123",
    )
  })

  it("rejects anything else", () => {
    expect(extractCalendarToken("")).toBeNull()
    expect(extractCalendarToken("abc")).toBeNull()
    expect(extractCalendarToken("https://timecalendar.app/ecoles/x")).toBeNull()
    expect(extractCalendarToken("/c/../../etc")).toBeNull()
    expect(extractCalendarToken("token with spaces")).toBeNull()
  })
})
