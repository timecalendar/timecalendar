import { normalizeCalendarUrl, validateIcalUrl } from "./validate-url"

// The pure pre-filter (90% logic glob). Asserts the LITERAL keys it returns
// (the test-file literal-string exemption applies); the screen maps them to t().
describe("validateIcalUrl", () => {
  it("accepts a valid http URL", () => {
    expect(validateIcalUrl("http://example.com/cal.ics")).toBeNull()
  })

  it("accepts a valid https URL", () => {
    expect(validateIcalUrl("https://example.com/cal.ics")).toBeNull()
  })

  it("accepts a URL despite surrounding whitespace (trims first)", () => {
    expect(validateIcalUrl("  https://example.com/cal.ics  ")).toBeNull()
  })

  it("rejects an empty string with the empty key", () => {
    expect(validateIcalUrl("")).toBe("calendarSources.icalUrl.error.empty")
  })

  it("rejects a whitespace-only string with the empty key", () => {
    expect(validateIcalUrl("   ")).toBe("calendarSources.icalUrl.error.empty")
  })

  it("rejects a non-URL value with the invalid key", () => {
    expect(validateIcalUrl("not a url")).toBe(
      "calendarSources.icalUrl.error.invalid",
    )
  })

  it("rejects a non-http(s) scheme with the invalid key", () => {
    expect(validateIcalUrl("ftp://example.com/cal.ics")).toBe(
      "calendarSources.icalUrl.error.invalid",
    )
  })

  it.each([
    "webcal://example.com/cal.ics",
    "WEBCAL://example.com/cal.ics",
    "webcals://example.com/cal.ics",
    "HTTPS://Example.com/cal.ics",
  ])("accepts %s like the QR route does (G3-M5)", (url) => {
    expect(validateIcalUrl(url)).toBeNull()
  })

  it.each([
    "https://exa mple.com/cal.ics",
    "https://example.com/my cal.ics",
    "https://example.com/\ncal.ics",
    "https://example.com/\u0000cal.ics",
    "https://",
    "https:///cal.ics",
    "webcal://",
    "http:example.com/cal.ics",
  ])("rejects malformed or hostless %j with the invalid key", (url) => {
    expect(validateIcalUrl(url)).toBe("calendarSources.icalUrl.error.invalid")
  })
})

describe("normalizeCalendarUrl", () => {
  it("rewrites webcal and webcals to https, case-insensitively", () => {
    expect(normalizeCalendarUrl("webcal://example.com/a.ics")).toEqual({
      kind: "valid",
      url: "https://example.com/a.ics",
    })
    expect(normalizeCalendarUrl(" WebCals://example.com/A.ics ")).toEqual({
      kind: "valid",
      url: "https://example.com/A.ics",
    })
  })

  it("keeps http(s) and lower-cases only the scheme, passing the rest verbatim", () => {
    expect(normalizeCalendarUrl("HTTP://Example.com/Path?Q=1%20")).toEqual({
      kind: "valid",
      url: "http://Example.com/Path?Q=1%20",
    })
  })

  it("classifies empty and invalid input", () => {
    expect(normalizeCalendarUrl("  ")).toEqual({ kind: "empty" })
    expect(normalizeCalendarUrl("mailto:a@b.c")).toEqual({ kind: "invalid" })
  })
})
