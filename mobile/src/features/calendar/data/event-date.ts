/** One event on one day. The day is only there for a date of an event that repeats. */
export interface EventDate {
  uid: string
  /** The day in the name of the date, YYYY-MM-DD. It is not always the day on screen. */
  day?: string | undefined
}

/** The key of a date in a list. Never read an event back from it: carry both values. */
export const eventKey = ({ uid, day }: EventDate): string =>
  day === undefined ? uid : `${uid}:${day}`
