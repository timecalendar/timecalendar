import type { TFunction } from "i18next"

import { formatClockTime } from "@/features/calendar/data"
import {
  formatHomeDayHeading,
  isInLaterWeek,
  isTomorrow,
  type NextActiveDay,
} from "@/features/home/data"

import { countsLabel } from "./agenda-columns"

// What Home says above the next active day's events, in plain sentences: no
// chained separators.

export type NextDayLabels = {
  /** "Tomorrow", or "Monday 14 Dec" further out. */
  title: string
  /** "Monday 14 Dec", for "Open Monday 14 Dec in Calendar". */
  dayName: string
  /** "Next week" once the day sits past this week's Sunday. */
  tag: string | undefined
  /** "2 classes, 9:00 AM to 3:30 PM", or "2 events" for all-day items. */
  detail: string
}

export function nextDayLabels(
  t: TFunction,
  nextDay: NextActiveDay,
  now: Date,
  locale: "fr" | "en",
  zone: string,
  uses24HourClock: boolean | null,
): NextDayLabels {
  const counts = countsLabel(t, nextDay.counts)
  const { firstTimedStart, lastTimedEnd } = nextDay
  const clock = (date: Date) =>
    formatClockTime(date, locale, zone, uses24HourClock)
  const detail =
    counts === undefined
      ? t("home.comingUp.eventCount", { count: nextDay.events.length })
      : firstTimedStart === undefined || lastTimedEnd === undefined
        ? counts
        : t("home.nextDay.span", {
            counts,
            from: clock(firstTimedStart),
            to: clock(lastTimedEnd),
          })
  const dayName = formatHomeDayHeading(nextDay.day, locale, zone)
  return {
    title: isTomorrow(nextDay.day, now, zone)
      ? t("home.nextDay.tomorrow")
      : dayName,
    dayName,
    tag: isInLaterWeek(nextDay.day, now, zone)
      ? t("home.nextDay.nextWeek")
      : undefined,
    detail,
  }
}
