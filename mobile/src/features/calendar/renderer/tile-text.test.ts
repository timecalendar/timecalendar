import { usePlatform } from "@/test-support/platform"

import { cappedLineHeight, wrapTilePlace } from "./tile-text"

// The text of a tile in the week of a phone, Monday to Friday, and in its day view.
const WEEK = 57
const DAY = 330
const LARGEST = 1.25

const LONG_NAME = "Bâtiment Paul-Langevin, amphithéâtre A"

const wrap = (place: string, width: number, room = 3, scale = 1) =>
  wrapTilePlace({ place, width, room, scale })

describe("wrapTilePlace", () => {
  it("keeps every word whole at the normal and at the largest text", () => {
    expect(wrap(LONG_NAME, WEEK).lines).toEqual([
      "Bâtiment",
      "Paul-",
      "Langevin…",
    ])
    const { lines, scale } = wrap(LONG_NAME, WEEK, 3, LARGEST)
    expect(lines).toEqual(["Bâtiment", "Paul-", "Langevin,"])
    expect(scale).toBeGreaterThan(1.1)
    expect(scale).toBeLessThan(LARGEST)
    expect(wrap(LONG_NAME, DAY)).toEqual({ lines: [LONG_NAME], scale: 1 })
    expect(wrap(LONG_NAME, DAY, 3, LARGEST)).toEqual({
      lines: [LONG_NAME],
      scale: LARGEST,
    })
  })

  it("breaks a name after its hyphen only when it is wider than the tile", () => {
    expect(wrap("Salle B-1", 45).lines).toEqual(["Salle", "B-1"])
    expect(wrap("Hôpital Saint-Joseph", WEEK).lines).toEqual([
      "Hôpital",
      "Saint-",
      "Joseph",
    ])
    expect(wrap("Hôpital Saint-Joseph", 80).lines).toEqual([
      "Hôpital",
      "Saint-Joseph",
    ])
    expect(wrap("- Salle 12", 30).lines).toEqual(["-", "Salle", "12"])
  })

  it("ends on whole words when the lines are too few", () => {
    expect(wrap("Aile Nord de Saint-Joseph", WEEK, 2).lines).toEqual([
      "Aile Nord",
      "de Saint-…",
    ])
    expect(wrap("Aile B du site Nord", WEEK, 1).lines).toEqual(["Aile B du…"])
    // Without room for the ellipsis the last word stays, alone and whole.
    expect(wrap("Bâtiment Nord", 50, 1).lines).toEqual(["Bâtiment"])
  })

  it("gives a word wider than the tile the last line, for the system to end", () => {
    expect(wrap("Bibliothèque", WEEK).lines).toEqual(["Bibliothèque"])
    expect(wrap("Grand amphithéâtre Nord", WEEK).lines).toEqual([
      "Grand",
      "amphithéâtre",
    ])
    // Smaller letters would not save it, so it keeps those of the student.
    expect(wrap("Bibliothèque", WEEK, 3, LARGEST).scale).toBe(LARGEST)
  })

  it("follows a text size under the default, and takes an empty place", () => {
    expect(wrap("Labo C210", 60, 3, 0.85)).toEqual({
      lines: ["Labo C210"],
      scale: 0.85,
    })
    expect(wrap("", WEEK).lines).toEqual([""])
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
