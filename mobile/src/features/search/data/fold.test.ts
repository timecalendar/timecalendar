import {
  foldString,
  foldText,
  mergeRanges,
  queryTokens,
  sourceRange,
} from "./fold"

describe("foldText", () => {
  it("lowercases and strips French diacritics", () => {
    expect(foldString("Contrôle Évaluation à l'École")).toBe(
      "controle evaluation a l'ecole",
    )
  })

  it("folds ligatures and typographic quotes", () => {
    expect(foldString("Cœur d’Œuvre ÆSTHÉTIQUE straße")).toBe(
      "coeur d'oeuvre aesthetique strasse",
    )
  })

  it("maps folded offsets back to source offsets across length changes", () => {
    const source = "Œuvre é"
    const folded = foldText(source)
    expect(folded.text).toBe("oeuvre e")
    // "uvre" starts at folded 2 but source 1 (Œ became two units).
    const index = folded.text.indexOf("uvre")
    expect(sourceRange(folded, index, index + 4)).toEqual({ start: 1, end: 5 })
    // The trailing "e" is the precomposed é at source 6.
    expect(sourceRange(folded, 7, 8)).toEqual({ start: 6, end: 7 })
  })

  it("drops combining marks of decomposed input but keeps their span", () => {
    const source = "Café noir"
    const folded = foldText(source)
    expect(folded.text).toBe("cafe noir")
    expect(sourceRange(folded, 0, 4)).toEqual({ start: 0, end: 4 })
    expect(sourceRange(folded, 5, 9)).toEqual({ start: 6, end: 10 })
  })

  it("keeps astral code points as one source span", () => {
    const folded = foldText("a😀b")
    expect(folded.text).toBe("a😀b")
    expect(sourceRange(folded, 3, 4)).toEqual({ start: 3, end: 4 })
  })

  it("maps an empty range to the source start", () => {
    expect(sourceRange(foldText(""), 0, 0)).toEqual({ start: 0, end: 0 })
  })
})

describe("mergeRanges", () => {
  it("sorts, merges overlaps and touching ranges, drops empty ones", () => {
    expect(
      mergeRanges([
        { start: 8, end: 10 },
        { start: 0, end: 3 },
        { start: 2, end: 5 },
        { start: 5, end: 6 },
        { start: 7, end: 7 },
      ]),
    ).toEqual([
      { start: 0, end: 6 },
      { start: 8, end: 10 },
    ])
  })

  it("does not mutate its input", () => {
    const input = [
      { start: 0, end: 2 },
      { start: 1, end: 4 },
    ]
    mergeRanges(input)
    expect(input[0]).toEqual({ start: 0, end: 2 })
  })
})

describe("queryTokens", () => {
  it("splits on whitespace, folds and dedupes", () => {
    expect(queryTokens("  Amphi  ÉCONOMIE amphi ")).toEqual([
      "amphi",
      "economie",
    ])
  })

  it("returns no tokens for a blank query", () => {
    expect(queryTokens("   ")).toEqual([])
  })
})
