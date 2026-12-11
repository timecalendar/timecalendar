import { normalizeSubjectEmoji, SUBJECT_EMOJIS } from "./emojis"

describe("normalizeSubjectEmoji", () => {
  it("accepts every curated emoji verbatim", () => {
    for (const { emoji } of SUBJECT_EMOJIS)
      expect(normalizeSubjectEmoji(` ${emoji} `)).toBe(emoji)
  })

  it("restores the variation selector a keyboard may drop", () => {
    expect(normalizeSubjectEmoji("⚖")).toBe("⚖️")
    expect(normalizeSubjectEmoji("\u{1F5E3}")).toBe("🗣️")
  })

  it("rejects anything outside the set", () => {
    for (const value of ["", "  ", "🦄", "📚📚", "\uD83D", "abc", null])
      expect(normalizeSubjectEmoji(value)).toBeUndefined()
    expect(normalizeSubjectEmoji(undefined)).toBeUndefined()
  })
})
