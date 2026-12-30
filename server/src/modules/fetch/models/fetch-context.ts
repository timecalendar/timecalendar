import {
  CalendarFetchFinalDisposition,
  CalendarFetchOutcome,
} from "./calendar-fetch-failure"

/**
 * What a student who waits can still ask of the school: until when, in epoch ms,
 * and how many requests. Shared by the pasted link and its correction.
 */
export type ImportEffort = { readonly endsAt: number; attemptsLeft: number }

/** HTTP conditional request validators returned by an upstream calendar server. */
export type HttpValidators = {
  etag?: string
  lastModified?: string
}

/** Hooks for conditional HTTP requests (`If-None-Match` / `If-Modified-Since`). */
export type ConditionalFetchContext = {
  validators?: HttpValidators
  onResponseValidators?: (validators: HttpValidators) => void
}

export type FetchContext = {
  signal?: AbortSignal
  /** Set when a student waits for an import. */
  importEffort?: ImportEffort
  conditional?: ConditionalFetchContext
  onAttempt?: () => void
  onFinal?: (
    classification: CalendarFetchOutcome,
    disposition: CalendarFetchFinalDisposition,
  ) => void
}
