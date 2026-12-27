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

// The least a title keeps beside its countdown at the default text size: a
// narrower row puts the countdown under the title.
const TITLE_WIDTH_BASE = 112

// Coming up's leading slot at the default text size: a compact day badge
// ("Mon" over "14", with up to four course dots) or a glyph, as tight as a
// native grouped row's leading image.
const COMING_UP_LEADING_BASE = 44

export const AGENDA_COLUMN_GAP = Spacing.twoHalf

export type AgendaColumns = {
  /** Accessibility text sizes stack the time above the title instead. */
  stacked: boolean
  timeWidth: number
  /** The least a title keeps on the line of its countdown. */
  titleWidth: number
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
  const { fontScale } = useWindowDimensions()
  const base =
    uses24HourClock === false ? TIME_COLUMN_BASE.h12 : TIME_COLUMN_BASE.h24
  const scale = Math.max(1, fontScale)
  const timeWidth = Math.ceil(base * scale)
  const barLeadingWidth =
    EVENT_ACCENT_BAR_WIDTH + AGENDA_COLUMN_GAP - ListGeometry.leadingGap
  return {
    stacked: isAccessibilityTextSize(fontScale),
    timeWidth,
    titleWidth: Math.ceil(TITLE_WIDTH_BASE * scale),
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
