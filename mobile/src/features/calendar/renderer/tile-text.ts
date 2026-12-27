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

/** Letters of about the same width, as a part of the size of the text (weight 600). */
const LETTER_WIDTHS = new Map(
  (
    [
      [0.29, "ijlI.,:;'’!|()"],
      [0.36, "frt-"],
      [0.52, "cksvxyzJ"],
      [0.57, "abdeghnopquEFL0123456789"],
      [0.67, "ABCDGKPRSTUVXYZ"],
      [0.73, "HNOQw"],
      [0.88, "mMW"],
    ] as const
  ).flatMap(([width, letters]) =>
    [...letters].map((letter) => [letter, width] as const),
  ),
)
/** Any other sign, such as an emoji. */
const WIDEST_LETTER = 1.25
/** The letters of the iPhone are wider than those of Android, which the table has. */
const IPHONE_LETTERS = 1.06

/**
 * The width of a word of a title, or a little more: a word that seems to fit beside a symbol
 * must not touch it. Nothing measures a text before it is drawn.
 */
export function wordWidth(word: string, fontSize: number): number {
  let width = 0
  for (const letter of word.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))
    width += LETTER_WIDTHS.get(letter) ?? WIDEST_LETTER
  return width * fontSize * (Platform.OS === "ios" ? IPHONE_LETTERS : 1)
}

/** The first word of a title: it is never cut to leave room for a symbol. */
export function firstWord(title: string): string {
  return title.trim().split(/\s+/, 1)[0] ?? ""
}

/**
 * A title whose first line ends before a symbol of `symbolRoom` points, and whose other
 * lines have the whole width. Its first word must fit there (see `wordWidth`).
 */
export function titleBesideSymbol(
  title: string,
  width: number,
  symbolRoom: number,
  fontSize: number,
): string {
  const room = Math.floor((width - symbolRoom) / (fontSize * LETTER_WIDTH))
  const words = title.trim().split(/\s+/)
  let first = words[0] ?? ""
  let count = 1
  for (const word of words.slice(1)) {
    const longer = `${first} ${word}`
    if (longer.length > room) break
    first = longer
    count += 1
  }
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
