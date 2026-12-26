import { intlClock, readRepeat } from "@timecalendar/client-core/events"

import { eventKey } from "@/features/calendar/data/event-date"
import type {
  EventSeries,
  PersonalEventRow,
  StoredEvents,
} from "@/features/personal-events"

// Basketball, every Thursday from 15 October to 17 December 2026, 18:30 to 20:00 in
// Paris. The practice of 22 October is moved to Friday 23, and the one of 5 November is
// removed. Give it to a read, or put it in the database (`saveEvents`).

export const BASKET_RULE = {
  from: "2026-10-15",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: "2026-12-17",
  zone: "Europe/Paris",
}

/** The rule of the series with other values, as the database holds it. */
export const otherRule = (values: object): string =>
  JSON.stringify({ ...BASKET_RULE, ...values })

export const BASKET: PersonalEventRow = {
  uid: "basket",
  title: "Basketball",
  color: "#E91E63",
  startsAt: "2026-10-15T16:30:00.000Z",
  endsAt: "2026-10-15T18:00:00.000Z",
  exportedAt: "2026-09-01T00:00:00.000Z",
  location: "Gym",
  description: null,
  exam: null,
  fieldStates: null,
  repeat: JSON.stringify(BASKET_RULE),
  partOf: null,
}

/** What the reads say of a date of the series, for a screen that gets its events ready. */
export const inSeries = (values: Partial<EventSeries> = {}): EventSeries => ({
  rule: readRepeat(BASKET_RULE, intlClock),
  isOwn: false,
  isChanged: false,
  family: "basket",
  ...values,
})

/** The `partOf` of the event that replaces a date of the series. */
export const replaces = (day: string): string =>
  JSON.stringify({ event: "basket", day })

export const ON_FRIDAY: PersonalEventRow = {
  ...BASKET,
  uid: "friday-23",
  startsAt: "2026-10-23T16:30:00.000Z",
  endsAt: "2026-10-23T18:00:00.000Z",
  repeat: null,
  partOf: replaces("2026-10-22"),
}

/** An event that does not repeat, in the middle of the series. */
export const DENTIST: PersonalEventRow = {
  ...BASKET,
  uid: "dentist",
  title: "Dentist",
  startsAt: "2026-10-27T09:00:00.000Z",
  endsAt: "2026-10-27T09:30:00.000Z",
  location: null,
  repeat: null,
}

export const WEEKLY_SERIES: StoredEvents = {
  rows: [BASKET, DENTIST, ON_FRIDAY],
  marks: [{ date: { event: "basket", day: "2026-11-05" }, hidden: true }],
}

/** The key of one date of a series. */
export const dateKey = (uid: string, day: string) => eventKey({ uid, day })

/** The first five weeks: the key of every date and when it starts, in order. */
export const FIRST_FIVE_WEEKS = {
  range: {
    from: new Date("2026-10-12T00:00:00.000Z"),
    to: new Date("2026-11-16T00:00:00.000Z"),
  },
  dates: [
    [dateKey("basket", "2026-10-15"), "2026-10-15T16:30:00.000Z"],
    [dateKey("friday-23", "2026-10-22"), "2026-10-23T16:30:00.000Z"],
    ["dentist", "2026-10-27T09:00:00.000Z"],
    // The clocks change on 25 October: still 18:30 in Paris.
    [dateKey("basket", "2026-10-29"), "2026-10-29T17:30:00.000Z"],
    [dateKey("basket", "2026-11-12"), "2026-11-12T17:30:00.000Z"],
  ],
}

/** Rows that count how many times one of their columns is read. */
export function countReads(
  rows: readonly PersonalEventRow[],
  column: "repeat" | "startsAt",
) {
  const reads = { count: 0 }
  // Not a getter in an object literal: Babel reads that one when it copies the object.
  const counted = rows.map((row) =>
    Object.defineProperty({ ...row }, column, {
      enumerable: true,
      get: () => {
        reads.count += 1
        return row[column]
      },
    }),
  )
  return { rows: counted, reads }
}
