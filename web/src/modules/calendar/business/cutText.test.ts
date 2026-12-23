import { describe, expect, it } from "vitest"
import { cutText } from "./cutText"

describe("cutText", () => {
  it("keeps a text within the limit", () => {
    expect(cutText("TD 1", 4)).toBe("TD 1")
  })

  it("cuts at the limit", () => {
    expect(cutText("TD 1, TD 2", 4)).toBe("TD 1")
  })

  it.each([
    ["an emoji", "🧪"],
    ["a joined emoji", "👨\u200D💻"],
    ["a flag", "🇫🇷"],
    ["a decomposed accent", "e\u0301"],
  ])("drops %s rather than half of it", (_, character) => {
    const text = `${"a".repeat(9)}${character}b`
    const whole = 9 + character.length
    for (let limit = 9; limit < whole; limit += 1)
      expect(cutText(text, limit)).toBe("a".repeat(9))
    expect(cutText(text, whole)).toBe(`${"a".repeat(9)}${character}`)
  })
})
