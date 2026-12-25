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
