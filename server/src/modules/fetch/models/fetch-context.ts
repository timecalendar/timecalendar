import {
  CalendarFetchFinalDisposition,
  CalendarFetchOutcome,
} from "./calendar-fetch-failure"

/**
 * What a student who waits can still ask of the school: until when, in epoch ms,
 * and how many requests. Shared by the pasted link and its correction.
 */
export type ImportEffort = { readonly endsAt: number; attemptsLeft: number }

export type FetchContext = {
  signal?: AbortSignal
  /** Set when a student waits for an import. */
  importEffort?: ImportEffort
  onAttempt?: () => void
  onFinal?: (
    classification: CalendarFetchOutcome,
    disposition: CalendarFetchFinalDisposition,
  ) => void
}
