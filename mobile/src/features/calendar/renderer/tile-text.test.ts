import { usePlatform } from "@/test-support/platform"

import { breakableAfterHyphens, cappedLineHeight } from "./tile-text"

describe("breakableAfterHyphens", () => {
  it("lets a name go on after its hyphen, and keeps the number of a room whole", () => {
    expect(breakableAfterHyphens("Bâtiment Paul-Langevin, amphi A")).toBe(
      "Bâtiment Paul-\u200BLangevin, amphi A",
    )
    expect(breakableAfterHyphens("Saint-Étienne-du-Mont")).toBe(
      "Saint-\u200BÉtienne-\u200Bdu-\u200BMont",
    )
    for (const place of ["Salle B-123", "2-14", "- Salle 12 -", "A--B", ""]) {
      expect(breakableAfterHyphens(place)).toBe(place)
    }
  })
})

describe("cappedLineHeight", () => {
  describe("on Android", () => {
    usePlatform("android")

    it("takes back what the phone adds over the limit of the letters", () => {
      expect(cappedLineHeight(13, 2, 1.25) * 2).toBeCloseTo(13 * 1.25)
      expect(cappedLineHeight(24, 2, 1) * 2).toBe(24)
      expect(cappedLineHeight(13, 1.25, 1.25)).toBe(13)
      expect(cappedLineHeight(13, 0.85, 1.25)).toBe(13)
    })
  })

  describe("on iPhone", () => {
    usePlatform("ios")

    it("leaves the line height, which the system limits itself", () => {
      expect(cappedLineHeight(13, 3.1, 1.25)).toBe(13)
    })
  })
})
