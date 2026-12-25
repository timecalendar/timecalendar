import {
  CalendarFetchFinalDisposition,
  CalendarFetchOutcome,
} from "./calendar-fetch-failure"

export type FetchContext = {
  signal?: AbortSignal
  /** Set when a student waits for an import: when to give up, in epoch ms. */
  importEndsAt?: number
  onAttempt?: () => void
  onFinal?: (
    classification: CalendarFetchOutcome,
    disposition: CalendarFetchFinalDisposition,
  ) => void
}
