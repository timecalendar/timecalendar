import { CASES } from "./cases"
import { JOINING_CASES } from "./joiningCases"
import { LINE_CASES } from "./lineCases"
import { OFFER_CASES } from "./offerCases"
import { REFUSED_CALENDARS } from "./refusedCalendarCases"

/** Every script written by hand. */
export const ALL_CASES = [
  ...CASES,
  ...JOINING_CASES,
  ...OFFER_CASES,
  ...LINE_CASES,
  ...REFUSED_CALENDARS,
]
