import type { TFunction } from "i18next"
import { useWindowDimensions } from "react-native"

import { EVENT_ACCENT_BAR_WIDTH } from "@/design"
import type { DayCounts } from "@/features/home/data"
import { joinDot } from "@/features/tasks-hub/data"
import { isAccessibilityTextSize, ListGeometry, Spacing } from "@/theme"

// Home's one column grammar: every agenda row and every Coming up row puts a
// time (or day) column first, then the course bar, then the text, so times,
// bars and titles line up down the whole screen.

// The widest start time at the default text size: "08:30" on the 24-hour
// clock, "12:30 PM" on the 12-hour one ("Journée" fits the 24-hour width).
const TIME_COLUMN_BASE = { h24: 52, h12: 72 } as const

export const AGENDA_COLUMN_GAP = Spacing.twoHalf

export type AgendaColumns = {
  /** Accessibility text sizes stack the time above the title instead. */
  stacked: boolean
  timeWidth: number
  /**
   * The ListRow leading width that starts a Coming up row's text where an
   * agenda row's title starts (ListRow adds its own leading gap).
   */
  leadingWidth: number
}

export function useAgendaColumns(
  uses24HourClock: boolean | null,
): AgendaColumns {
  const { fontScale } = useWindowDimensions()
  const base =
    uses24HourClock === false ? TIME_COLUMN_BASE.h12 : TIME_COLUMN_BASE.h24
  const timeWidth = Math.ceil(base * Math.max(1, fontScale))
  return {
    stacked: isAccessibilityTextSize(fontScale),
    timeWidth,
    leadingWidth:
      timeWidth +
      2 * AGENDA_COLUMN_GAP +
      EVENT_ACCENT_BAR_WIDTH -
      ListGeometry.leadingGap,
  }
}

/** "3 classes · 1 personal event", or undefined when nothing takes place. */
export function countsLabel(t: TFunction, counts: DayCounts) {
  if (counts.classes === 0 && counts.personal === 0) return undefined
  return joinDot([
    counts.classes > 0
      ? t("home.summary.classes", { count: counts.classes })
      : undefined,
    counts.personal > 0
      ? t("home.summary.personal", { count: counts.personal })
      : undefined,
  ])
}

const MINUTES_PER_HOUR = 60

/** "18 min", "2 h", "1 h 20 min" — Event Details' duration copy. */
export function durationLabel(t: TFunction, totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR)
  const minutes = totalMinutes % MINUTES_PER_HOUR
  if (hours === 0) return t("eventDetails.duration.minutes", { minutes })
  if (minutes === 0) return t("eventDetails.duration.hours", { hours })
  return t("eventDetails.duration.hoursMinutes", { hours, minutes })
}

// How a row's time column reads: "All day", or the start over the end on the
// device clock.
export type AgendaRowTime =
  | { kind: "allDay" }
  | {
      kind: "timed"
      locale: "fr" | "en"
      zone: string
      uses24Hour: boolean | null
    }

export const ALL_DAY: AgendaRowTime = { kind: "allDay" }

export function timedRowTime(
  locale: "fr" | "en",
  zone: string,
  uses24Hour: boolean | null,
): AgendaRowTime {
  return { kind: "timed", locale, zone, uses24Hour }
}
