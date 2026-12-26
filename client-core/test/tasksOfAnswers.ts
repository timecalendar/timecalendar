import type { SeriesContent, SeriesEvent } from "../src/events"
import { BASKETS } from "./basketDates"

// A practice on Thursdays, and on Fridays or Saturdays: one of the two changed days, each
// with its task, is of the series, and the other one is an event of its own.

const [BASKET] = BASKETS.events
const repeat = BASKET!.repeat!

export const THURSDAYS_AND_FRIDAYS = {
  ...repeat,
  weekdays: [4, 5],
} as const
export const THURSDAYS_AND_SATURDAYS = {
  ...repeat,
  weekdays: [4, 6],
} as const

const changedOn = (day: string): SeriesEvent => ({
  ...BASKET!,
  id: `on ${day}`,
  repeat: null,
  partOf: { event: "basket", day },
  time: {
    startsAt: new Date(`${day}T17:30:00Z`),
    endsAt: new Date(`${day}T19:00:00Z`),
  },
})
const FRIDAY = changedOn("2026-10-30")
const SATURDAY = changedOn("2026-10-31")
const taskOf = (event: SeriesEvent, text: string) => ({
  id: text,
  owner: { personalEvent: event.id },
  text,
  done: false,
  position: "V",
})

/** A deletion of all takes "Ball" with Thursdays and Fridays, and "Shoes" with Saturdays. */
export const WITH_FRIDAYS: SeriesContent = {
  events: [{ ...BASKET!, repeat: THURSDAYS_AND_FRIDAYS }, FRIDAY, SATURDAY],
  marks: [],
  tasks: [taskOf(FRIDAY, "Ball"), taskOf(SATURDAY, "Shoes")],
}
export const WITH_SATURDAYS: SeriesContent = {
  ...WITH_FRIDAYS,
  events: [{ ...BASKET!, repeat: THURSDAYS_AND_SATURDAYS }, FRIDAY, SATURDAY],
}
