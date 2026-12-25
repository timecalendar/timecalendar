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
 * A place whose names may go on after their hyphen on the next line ("Paul-" then
 * "Langevin"), with a zero-width space. The number of a room ("B-123") stays whole. For
 * the drawn text alone: a screen reader reads the place as it was written.
 */
export function breakableAfterHyphens(place: string): string {
  return place.replace(/([^\d\s-]-)(?=[^\d\s-])/g, "$1\u200B")
}
