import { normalizeSubjectKey } from "./normalize"

describe("normalizeSubjectKey", () => {
  it("trims, collapses whitespace and lower-cases", () => {
    expect(normalizeSubjectKey("  INF3042_GR2_TD_S1  ")).toBe(
      "inf3042_gr2_td_s1",
    )
    expect(normalizeSubjectKey("Analyse   de\tdonnées\n L3")).toBe(
      "analyse de données l3",
    )
  })

  it("folds a decomposed accent onto the composed spelling (NFC)", () => {
    expect(normalizeSubjectKey("Modélisation")).toBe(
      normalizeSubjectKey("Modélisation"),
    )
  })

  it("treats a no-break space as a space (U+00A0)", () => {
    expect(normalizeSubjectKey("INF3042\u00A0GR2\u00A0 ")).toBe("inf3042 gr2")
  })

  it("drops zero-width characters (U+200B, U+200C, U+2060, U+FEFF)", () => {
    expect(normalizeSubjectKey("\uFEFFINF\u200B3042\u200C_GR2\u2060")).toBe(
      "inf3042_gr2",
    )
    expect(normalizeSubjectKey("\u200B \u200B")).toBe("")
  })

  it("keeps genuinely different codes apart", () => {
    expect(normalizeSubjectKey("INF3042_GR1_TD")).not.toBe(
      normalizeSubjectKey("INF3042_GR2_TD"),
    )
  })

  it("folds a blank or missing title to the empty key", () => {
    expect(normalizeSubjectKey("   ")).toBe("")
    expect(normalizeSubjectKey(undefined)).toBe("")
  })
})
