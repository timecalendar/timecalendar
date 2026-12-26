/** One event on one day. The day is only there for a date of an event that repeats. */
export interface EventDate {
  uid: string
  /** The day in the name of the date, YYYY-MM-DD. It is not always the day on screen. */
  day?: string | undefined
}

/**
 * The key of a date in a list. Never read an event back from it: carry both values.
 *
 * An event without a day keeps its id as its key: the reminders that are already planned
 * have it in their name. An id can hold any text but never starts with a space, because
 * every read trims it. So the space in front keeps the key of a date apart from every id.
 */
export const eventKey = ({ uid, day }: EventDate): string =>
  day === undefined ? uid : ` ${day} ${uid}`
