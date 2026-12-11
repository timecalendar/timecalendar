import { describe, expect, it } from "vitest"
import { normalizeIcalUrl } from "./icalUrl"

describe("normalizeIcalUrl", () => {
  it("accepts http and https URLs", () => {
    expect(normalizeIcalUrl("  https://ent.univ.fr/cal.ics  ")).toBe(
      "https://ent.univ.fr/cal.ics",
    )
    expect(normalizeIcalUrl("http://ent.univ.fr/cal.ics?group=1")).toBe(
      "http://ent.univ.fr/cal.ics?group=1",
    )
  })

  it("normalizes webcal and webcals schemes to https", () => {
    expect(normalizeIcalUrl("webcal://ent.univ.fr/feed.ics")).toBe(
      "https://ent.univ.fr/feed.ics",
    )
    expect(normalizeIcalUrl("WEBCALS://ent.univ.fr/feed.ics")).toBe(
      "https://ent.univ.fr/feed.ics",
    )
  })

  it("rejects empty, oversized, credentialed, and non-http URLs", () => {
    expect(normalizeIcalUrl("")).toBeNull()
    expect(normalizeIcalUrl("javascript:alert(1)")).toBeNull()
    expect(normalizeIcalUrl("ftp://ent.univ.fr/cal.ics")).toBeNull()
    expect(normalizeIcalUrl("https://user:pass@ent.univ.fr/cal.ics")).toBeNull()
    expect(normalizeIcalUrl("https://user@ent.univ.fr/cal.ics")).toBeNull()
    expect(
      normalizeIcalUrl(`https://ent.univ.fr/${"a".repeat(2050)}`),
    ).toBeNull()
  })
})
