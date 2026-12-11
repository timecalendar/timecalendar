import type { TFunction } from "i18next"

import {
  displayEventTitle,
  formatClockTime,
  formatTimeRange,
} from "@/features/calendar/data"
import { formatHomeDayName, type NextActiveDay } from "@/features/home/data"
import { joinDot } from "@/features/tasks-hub/data"

import { countsLabel } from "./agenda-columns"

// What Home says about the next active day, in its folded Coming up row and
// above its listed events alike.

export type NextDayLabels = {
  /** "Monday", or "Monday 21 Dec" past the coming week. */
  dayName: string
  /** "4 classes until 17:00", or "2 events" for a day of all-day items. */
  summary: string
  /** The same with the whole span, "4 classes · 08:00 – 17:00", to speak. */
  spokenSummary: string
  /** The first class's start ("08:00"), when the day has one. */
  start: string | undefined
  /** "First: Droit civil · Amphi Cassin". */
  subtitle: string | undefined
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
  const { firstTimed, firstTimedStart, lastTimedEnd } = nextDay
  const clock = (date: Date) =>
    formatClockTime(date, locale, zone, uses24HourClock)
  const range =
    firstTimedStart === undefined || lastTimedEnd === undefined
      ? undefined
      : formatTimeRange(
          firstTimedStart,
          lastTimedEnd,
          locale,
          zone,
          uses24HourClock,
        )
  const summary =
    counts === undefined
      ? t("home.comingUp.eventCount", { count: nextDay.events.length })
      : lastTimedEnd === undefined
        ? counts
        : t("home.comingUp.countsUntil", { counts, time: clock(lastTimedEnd) })
  const noTitle = t("calendar.event.noTitle")
  const lead = firstTimed ?? nextDay.events[0]
  const subtitle =
    lead === undefined
      ? undefined
      : firstTimed === undefined
        ? displayEventTitle(lead.title, noTitle)
        : joinDot([
            t("home.comingUp.first", {
              title: displayEventTitle(firstTimed.title, noTitle),
            }),
            firstTimed.location === undefined ||
            firstTimed.location.length === 0
              ? undefined
              : firstTimed.location,
          ])
  return {
    dayName: formatHomeDayName(nextDay.day, now, locale, zone),
    summary,
    spokenSummary: counts === undefined ? summary : joinDot([counts, range]),
    start: firstTimedStart === undefined ? undefined : clock(firstTimedStart),
    subtitle,
  }
}
