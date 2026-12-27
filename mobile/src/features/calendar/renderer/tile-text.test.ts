import { usePlatform } from "@/test-support/platform"

import {
  cappedLineHeight,
  drawnPlace,
  drawnWidth,
  roughLineCount,
  titleBesideSymbol,
} from "./tile-text"

describe("drawnPlace", () => {
  it("lets a name go on after its hyphen, and keeps the number of a room whole", () => {
    expect(drawnPlace("Bâtiment Paul-Langevin, amphi A")).toBe(
      "Bâtiment Paul-\u200BLangevin, amphi A",
    )
    expect(drawnPlace("Saint-Étienne-du-Mont")).toBe(
      "Saint-\u200BÉtienne-\u200Bdu-\u200BMont",
    )
    for (const place of ["Salle B-123", "2-14", "- Salle 12 -", "A--B", ""]) {
      expect(drawnPlace(place)).toBe(place)
    }
  })

  it("leaves out the empty lines, which would take the room of the title", () => {
    expect(drawnPlace("B3\n\nB4")).toBe("B3\nB4")
    expect(drawnPlace("\r\nB3 \r\n \r\n B4\n")).toBe("B3\nB4")
  })
})

describe("roughLineCount", () => {
  // Nine letters to a line.
  const count = (text: string) => roughLineCount(text, 58, 11)

  it("counts the lines word by word, and the lines of the text itself", () => {
    expect(count("")).toBe(0)
    expect(count("Labo C210")).toBe(1)
    expect(count("Salle B105")).toBe(2)
    expect(count("B 1\nB 2")).toBe(2)
    expect(count("Paul-\u200BLangevin,")).toBe(2)
  })

  it("lets a word wider than the line go on below", () => {
    expect(count("Amphithéâtre A")).toBe(2)
    expect(count("Amphithéâtre Descartes")).toBe(3)
    expect(roughLineCount("AB", 1, 11)).toBe(2)
  })
})

describe("titleBesideSymbol", () => {
  usePlatform("android")
  // The first line, beside the symbol, has 60 points.
  const beside = (title: string, onOneLine = false) =>
    titleBesideSymbol(title, 60, 11, onOneLine)

  it("ends the first line before the symbol, and leaves the others whole", () => {
    expect(beside("Basket du jeudi soir")).toBe("Basket du\njeudi soir")
    expect(beside("Basket")).toBe("Basket")
    expect(beside("  Basket \n du soir ")).toBe("Basket du\nsoir")
  })

  it("measures the words after the first one too", () => {
    expect(beside("中文 口语课")).toBe("中文\n口语课")
    expect(beside("illi illi illi illi")).toBe("illi illi illi\nilli")
  })

  it("has no answer when the first word already reaches the symbol", () => {
    expect(beside("Musculation du soir")).toBeUndefined()
    expect(beside("Musculation", true)).toBeUndefined()
  })

  it("keeps room on one line for the … after the first word", () => {
    expect(beside("Volleyball", true)).toBe("Volleyball")
    expect(beside("Volleyball du soir")).toBe("Volleyball\ndu soir")
    expect(beside("Volleyball du soir", true)).toBeUndefined()
    expect(beside("Basket du soir", true)).toBe("Basket du soir")
  })

  it("keeps no room for a … when the whole title fits on one line", () => {
    expect(beside("Volleyball I", true)).toBe("Volleyball I")
  })
})

describe("drawnWidth", () => {
  // At 11 points and weight 600: measured in pictures of an iPhone, and read from the
  // font of Android.
  const widths = {
    ios: { Piano: 30, Basket: 36.7, Escalad: 41.7, Natation: 46.3 },
    android: { Piano: 28.3, Basket: 34.1, Football: 40.1, Natation: 42.3 },
  }

  describe.each(["ios", "android"] as const)("on %s", (os) => {
    usePlatform(os)

    it("is the real width or a little more, by the letters of the text", () => {
      for (const [text, real] of Object.entries(widths[os])) {
        const width = drawnWidth(text, 11)
        expect(width).toBeGreaterThanOrEqual(real)
        expect(width).toBeLessThan(real * 1.07)
      }
    })
  })

  it("gives a letter the width that it has without its accent", () => {
    expect(drawnWidth("Théâtre", 11)).toBe(drawnWidth("Theatre", 11))
    expect(drawnWidth("Théâtre".normalize("NFD"), 11)).toBe(
      drawnWidth("Theatre", 11),
    )
  })

  it("takes a sign of another alphabet, or an emoji, as a wide one", () => {
    expect(drawnWidth("🏀", 11)).toBeGreaterThan(drawnWidth("M", 11))
    expect(drawnWidth("篮球", 11)).toBeGreaterThan(drawnWidth("MM", 11))
  })

  it.each([
    ["joined parts", "🏊\u200D♀\uFE0F"],
    ["joined parts and a skin colour", "🏊🏽\u200D♀\uFE0F"],
    ["a family", "👨\u200D👩\u200D👧\u200D👦"],
    ["a skin colour", "🤸🏿"],
    ["a variation mark", "✈\uFE0F"],
    ["a flag", "🇫🇷"],
    [
      "the flag of a region",
      "🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}",
    ],
    ["a key", "1\uFE0F\u20E3"],
    ["a Korean syllable", "축"],
    ["a Korean syllable in parts", "축".normalize("NFD")],
  ])("counts what the eye sees as one sign: %s", (_case, sign) => {
    expect(drawnWidth(sign, 11)).toBe(drawnWidth("🏀", 11))
    expect(drawnWidth(sign + sign, 11)).toBe(drawnWidth("🏀🏀", 11))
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
