import type { EventSeries } from "./dates"

// What this version does not write yet. Every screen and every write asks here.

interface MaybeInSeries {
  series?: EventSeries | undefined
}

/**
 * A date of an event that repeats is only shown: nothing asks yet whether a change is for
 * this date, the following ones or all.
 */
export const isReadOnly = ({ series }: MaybeInSeries): boolean =>
  series !== undefined

/**
 * The series itself, on any of its dates. A task or an exam mark is on one date: it can
 * only go on a date that is an event of its own.
 */
export const isWholeSeries = ({ series }: MaybeInSeries): boolean =>
  series !== undefined && !series.isOwn

/** Refused before anything is written: the other dates would change too. */
export class RepeatingEventError extends Error {
  constructor() {
    super("This version does not write an event that repeats")
    this.name = "RepeatingEventError"
  }
}
