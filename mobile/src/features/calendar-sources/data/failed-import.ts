import {
  type ImportFailure,
  type ImportFailureReason,
  isSecret,
  readImportFailure,
} from "@timecalendar/client-core/import-recovery"

import { ApiError } from "@/api/mutator"

// A link that gave no calendar, for the step that repairs it. It lives as long
// as the import journey, in memory only: a link can open a timetable, so it is
// never a route parameter.
export interface FailedImport {
  /** Empty when it was a login code, which is never kept. */
  url: string
  failure: ImportFailure
  /** Counted by the server, to know which explanations help. */
  firstFailure: ImportFailureReason
  /** How many links failed before this one. */
  failedBefore: number
  /** How many times in a row this reason came back. */
  repeats: number
}

/** Why the server got no calendar, or null when the error says nothing of the link. */
export const failureOf = (error: unknown): ImportFailure | null =>
  error instanceof ApiError ? readImportFailure(error.body) : null

export const nextFailedImport = (
  last: FailedImport | null,
  url: string,
  failure: ImportFailure,
): FailedImport => ({
  url: isSecret(failure.reason) ? "" : url,
  failure,
  firstFailure: last?.firstFailure ?? failure.reason,
  failedBefore: last ? last.failedBefore + 1 : 0,
  repeats: last?.failure.reason === failure.reason ? last.repeats + 1 : 0,
})
