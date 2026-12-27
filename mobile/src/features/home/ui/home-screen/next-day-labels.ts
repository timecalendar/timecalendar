import type { TFunction } from "i18next"

import {
  formatHomeDayHeading,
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
