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

/**
 * The place of a class as a tile draws it on several lines. Empty lines are left out: they
 * would take the room of the title. A name may go on after its hyphen on the next line
 * ("Paul-" then "Langevin"), with a zero-width space, and the number of a room ("B-123")
 * stays whole. A screen reader reads the place as it was written.
 */
export function drawnPlace(place: string): string {
  return place
    .trim()
    .replace(/\s*\n\s*/g, "\n")
    .replace(/([^\d\s-]-)(?=[^\d\s-])/g, "$1\u200B")
}

/** The width of a letter in a tile, as a part of the size of the text: rather too wide. */
const LETTER_WIDTH = 0.58

/**
 * A title whose first line ends before a symbol of `symbolRoom` points, and whose other
 * lines have the whole width. Undefined when its first word already reaches the symbol.
 */
export function titleBesideSymbol(
  title: string,
  width: number,
  symbolRoom: number,
  fontSize: number,
): string | undefined {
  const room = Math.floor((width - symbolRoom) / (fontSize * LETTER_WIDTH))
  const words = title.trim().split(/\s+/)
  let first = ""
  let count = 0
  for (const word of words) {
    const longer = count === 0 ? word : `${first} ${word}`
    if (longer.length > room) break
    first = longer
    count += 1
  }
  if (count === 0) return undefined
  return count === words.length
    ? first
    : `${first}\n${words.slice(count).join(" ")}`
}

/**
 * About how many lines a text takes in `width` points, from its number of letters. It only
 * shares the lines of a tile between the title and the place: each has a limit of its own,
 * so a wrong count moves a line from one to the other and never hides that a text is cut.
 */
export function roughLineCount(
  text: string,
  width: number,
  fontSize: number,
): number {
  const room = Math.max(1, Math.floor(width / (fontSize * LETTER_WIDTH)))
  let lines = 0
  for (const paragraph of text.split("\n")) {
    let left = 0
    for (const { length } of paragraph.split(/[\s\u200B]+/)) {
      if (length === 0) continue
      if (length < left) {
        left -= length + 1
      } else {
        // A word wider than the line goes on below.
        const taken = Math.ceil(length / room)
        lines += taken
        left = taken * room - length
      }
    }
  }
  return lines
}
