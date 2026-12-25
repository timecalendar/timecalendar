import { normalizeCalendarUrl } from "./validate-url"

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

  it.each([
    "not a url",
    "ftp://example.com/cal.ics",
    "https://exa mple.com/cal.ics",
    "https://example.com/my cal.ics",
    "https://example.com/\ncal.ics",
    "https://example.com/\u0000cal.ics",
    "https://",
    "https:///cal.ics",
    "webcal://",
    "http:example.com/cal.ics",
  ])("tells that %j is not a link", (url) => {
    expect(normalizeCalendarUrl(url)).toEqual({ kind: "invalid" })
  })
})
