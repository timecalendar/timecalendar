import { Platform } from "react-native"

/**
 * The line height of a text whose letters stop growing at `max` (its
 * `maxFontSizeMultiplier`). Android applies that limit to the letters alone and lets the
 * lines grow with the text size of the phone, so the lines of a tile drift apart and the
 * circle of today is cut. iPhone limits both. For the texts of the calendar, whose boxes
 * have a computed height.
 */
export function cappedLineHeight(
  lineHeight: number,
  fontScale: number,
  max: number,
): number {
  return Platform.OS === "android" && fontScale > max
    ? (lineHeight * max) / fontScale
    : lineHeight
}

// Widths of the letters at 11 points, a little over those of Roboto and San Francisco:
// a word that is said to fit does fit. The lines are chosen before anything is drawn,
// because a second pass would move the text of the page under the eyes of the student.
const LETTER = 6.3
const CAPITAL = 7.3
const DIGIT = 6.8
const IDEOGRAPH = 11
const ELLIPSIS = "…"
const LETTER_WIDTHS = new Map(
  (
    [
      ["ijl.,:;'’|!", 3],
      ["I ", 3.2],
      ["tfr()/", 4.2],
      ["-", 4.9],
      ["mwMW", 9.8],
      ["0123456789", DIGIT],
      [ELLIPSIS, 8.5],
    ] as const
  ).flatMap(([letters, width]) =>
    [...letters].map((letter) => [letter, width] as const),
  ),
)

function letterWidth(letter: string): number {
  const known = LETTER_WIDTHS.get(letter)
  if (known !== undefined) return known
  if (letter >= "\u2E80") return IDEOGRAPH
  return letter === letter.toLowerCase() ? LETTER : CAPITAL
}

function textWidth(text: string): number {
  let width = 0
  for (const letter of text) width += letterWidth(letter)
  return width
}

/** The pieces of a word that may stand on two lines: a name breaks after its hyphen. */
const hyphenParts = (word: string) => word.split(/(?<=[^-]-)(?=[^-])/)

export type TilePlace = {
  /** One string per line, at least one. */
  lines: string[]
  /** How much its letters grow: less than asked where that keeps a word whole. */
  scale: number
}

/**
 * How the place of a class is written in its tile, on `room` lines at most. A line holds
 * whole words: a name wider than the tile breaks after its hyphen, and the words left out
 * become an ellipsis. Larger text grows only as far as the widest word that fits at the
 * normal size. A word that does not fit even then ends the text on a line of its own,
 * where the system cuts its end.
 */
export function wrapTilePlace({
  place,
  width,
  scale: wantedScale,
  room,
}: {
  place: string
  /** The width of the text in the tile, in points. */
  width: number
  scale: number
  room: number
}): TilePlace {
  const words = place.trim().split(/\s+/)
  let widest = 0
  for (const part of words.flatMap(hyphenParts)) {
    const partWidth = textWidth(part)
    if (partWidth <= width) widest = Math.max(widest, partWidth)
  }
  const scale = Math.min(wantedScale, Math.max(1, width / widest))
  // The tolerance keeps the widest word, which fits exactly, on its line.
  const fits = (text: string) => textWidth(text) * scale <= width + 0.01

  const lines: string[] = []
  let current = ""
  let cutWord = false
  for (const word of words) {
    const parts = fits(word) ? [word] : hyphenParts(word)
    for (const [index, part] of parts.entries()) {
      if (cutWord) break
      const joined =
        current !== "" && index === 0 ? `${current} ${part}` : current + part
      if (current === "" || fits(joined)) current = joined
      else {
        lines.push(current)
        current = part
      }
      cutWord = !fits(part)
    }
  }
  lines.push(current)
  if (lines.length <= room) return { lines, scale }

  const kept = lines.slice(0, room)
  kept.push(endedLine(kept.pop() ?? "", fits))
  return { lines: kept, scale }
}

/** The last line of a longer text: its whole words, then an ellipsis where one fits. */
function endedLine(line: string, fits: (text: string) => boolean): string {
  let kept = line
  while (kept !== "") {
    const ended = kept.replace(/[\s,;:]+$/, "") + ELLIPSIS
    if (fits(ended)) return ended
    kept = kept.slice(0, Math.max(0, kept.lastIndexOf(" ")))
  }
  return line
}
