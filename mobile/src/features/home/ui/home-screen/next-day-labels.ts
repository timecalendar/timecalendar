import type { TFunction } from "i18next"

import { type AppLocale, formatClockTime } from "@/features/calendar/data"
import {
  formatHomeDayHeading,
  formatHomeNearDay,
  isTomorrow,
  type NextActiveDay,
} from "@/features/home/data"

/** What Home says above the events of the next active day. */
export type NextDayLabels = {
  /** "Tomorrow", or "Monday 14 Dec" further out. */
  title: string
  /** "Monday 14 Dec", for "Open Monday 14 Dec in Calendar". */
  dayName: string
}

/** "Tomorrow at 09:00", "Monday at 09:00": what a student asks in the evening. */
export function nextStartLabel(
  t: TFunction,
  nextDay: NextActiveDay,
  {
    now,
    locale,
    displayZone,
    uses24HourClock,
  }: {
    now: Date
    locale: AppLocale
    displayZone: string
    uses24HourClock: boolean | null
  },
): string {
  const day = isTomorrow(nextDay.day, now, displayZone)
    ? t("home.nextDay.tomorrow")
    : formatHomeNearDay(nextDay.day, now, locale, displayZone)
  return nextDay.firstTimed === undefined
    ? day
    : t("home.nextDay.at", {
        day,
        time: formatClockTime(
          nextDay.firstTimed.startsAt,
          locale,
          displayZone,
          uses24HourClock,
        ),
      })
}

export function nextDayLabels(
  t: TFunction,
  nextDay: NextActiveDay,
  now: Date,
  locale: "fr" | "en",
  zone: string,
): NextDayLabels {
  const dayName = formatHomeDayHeading(nextDay.day, locale, zone)
  return {
    title: isTomorrow(nextDay.day, now, zone)
      ? t("home.nextDay.tomorrow")
      : dayName,
    dayName,
  }
}
