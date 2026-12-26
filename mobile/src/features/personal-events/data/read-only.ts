import type { EventSeries } from "./dates"

// What this version does not write. Every screen and every write asks here.

interface MaybeInSeries {
  series?: EventSeries | undefined
}

/** A newer version wrote its rule: a change here could replace it by accident. */
export const isReadOnly = ({ series }: MaybeInSeries): boolean =>
  series?.rule === null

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
