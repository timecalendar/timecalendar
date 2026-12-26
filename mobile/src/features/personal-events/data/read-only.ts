import type { EventSeries } from "./dates"

// What this version does not write: an event whose rule a newer version wrote. Every screen
// and every write asks here.

interface MaybeInSeries {
  series?: EventSeries | undefined
}

/** A change here could replace its rule by accident. */
export const isReadOnly = ({ series }: MaybeInSeries): boolean =>
  series?.rule === null

/** Whether a task or an exam mark can go on this date: it needs an event of its own. */
export const canHoldDate = ({ series }: MaybeInSeries): boolean =>
  series === undefined || series.rule !== null || series.isOwn

/** Refused before anything is written. */
export class UnknownRuleError extends Error {
  constructor() {
    super("This version does not know the rule of this event")
    this.name = "UnknownRuleError"
  }
}
