import type { TFunction } from "i18next"
import { useWindowDimensions } from "react-native"

import { EVENT_ACCENT_BAR_WIDTH } from "@/design"
import type { DayCounts } from "@/features/home/data"
import { isAccessibilityTextSize, ListGeometry, Spacing } from "@/theme"

// Home's column grammar: every agenda row puts a time column first, then the
// course bar, then the text, so times, bars and titles line up down the
// agenda. Coming up is a grouped card of its own with a compact leading slot.

// The widest start time at the default text size: "08:30" on the 24-hour
// clock, "12:30 PM" on the 12-hour one ("Journée" fits the 24-hour width).
const TIME_COLUMN_BASE = { h24: 52, h12: 72 } as const

// The least a title needs on its line and the widest countdown ("Encore 1 h
// 45"), both at the default text size. A row too narrow for the two puts the
// countdown under the title; one too narrow for the title alone puts the hours
// over it.
const TITLE_WIDTH_BASE = 112
const NOTE_WIDTH_BASE = 96

// Beside a sidebar the page is narrower than the window: a wide window counts
// as a large phone, never as more room than the card has.
const WIDEST_PHONE = 440

// Coming up's leading slot at the default text size: a compact day badge
// ("Mon" over "14", with up to four course dots) or a glyph, as tight as a
// native grouped row's leading image.
const COMING_UP_LEADING_BASE = 44

export const AGENDA_COLUMN_GAP = Spacing.twoHalf

export type AgendaColumns = {
  /** No room for a time column: the time stands above the title instead. */
  stacked: boolean
  timeWidth: number
  /** The countdown fits on the line of the title, after the time column. */
  noteFits: boolean
  /** The same for a row that has no time column. */
  noteFitsWithoutTime: boolean
  /**
   * The ListRow leading width that starts a Coming up row's text where an
   * agenda row's title starts (ListRow adds its own leading gap).
   */
  leadingWidth: number
  /** The same for a row that has no time column: its bar alone. */
  barLeadingWidth: number
  /** Coming up's compact leading slot: its day badge or glyph. */
  badgeWidth: number
}

export function useAgendaColumns(
  uses24HourClock: boolean | null,
): AgendaColumns {
  const { width, fontScale } = useWindowDimensions()
  const base =
    uses24HourClock === false ? TIME_COLUMN_BASE.h12 : TIME_COLUMN_BASE.h24
  const scale = Math.max(1, fontScale)
  const timeWidth = Math.ceil(base * scale)
  const barLeadingWidth =
    EVENT_ACCENT_BAR_WIDTH + AGENDA_COLUMN_GAP - ListGeometry.leadingGap
  const wordsWidth =
    Math.min(width, WIDEST_PHONE) -
    2 * (Spacing.four + ListGeometry.rowPaddingHorizontal) -
    EVENT_ACCENT_BAR_WIDTH -
    AGENDA_COLUMN_GAP
  const besideTime = wordsWidth - timeWidth - AGENDA_COLUMN_GAP
  const stacked =
    isAccessibilityTextSize(fontScale) || besideTime < TITLE_WIDTH_BASE * scale
  const withNote = (TITLE_WIDTH_BASE + NOTE_WIDTH_BASE) * scale
  return {
    stacked,
    timeWidth,
    noteFits: (stacked ? wordsWidth : besideTime) >= withNote,
    noteFitsWithoutTime: wordsWidth >= withNote,
    leadingWidth: timeWidth + AGENDA_COLUMN_GAP + barLeadingWidth,
    barLeadingWidth,
    badgeWidth: Math.ceil(COMING_UP_LEADING_BASE * scale),
  }
}

/** "3 classes and 1 personal event", or undefined when nothing takes place. */
export function countsLabel(t: TFunction, counts: DayCounts) {
  const classes =
    counts.classes > 0
      ? t("home.summary.classes", { count: counts.classes })
      : undefined
  const personal =
    counts.personal > 0
      ? t("home.summary.personal", { count: counts.personal })
      : undefined
  if (classes !== undefined && personal !== undefined) {
    return t("home.summary.counts", { classes, personal })
  }
  return classes ?? personal
}
