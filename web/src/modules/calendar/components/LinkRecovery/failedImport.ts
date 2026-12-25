import {
  type ImportFailure,
  type ImportFailureReason,
  planRecovery,
} from "@timecalendar/client-core/import-recovery"

/** What the student gave for the new calendar. Kept while they repair the link. */
export type PastedCalendar = {
  url: string
  name: string
  color: string
  schoolId?: string
  schoolName?: string
  /** The export assistant of the picked school, like `ade`. */
  assistant?: string
}

/** An import that gave no calendar, in the step that repairs it. */
export type FailedImport = {
  pasted: PastedCalendar
  failure: ImportFailure
  /** Counted by the server, to know which explanations help. */
  firstFailure: ImportFailureReason
  /** How many times in a row this reason came back. */
  repeats: number
}

export const planOf = ({ failure, pasted }: FailedImport) =>
  planRecovery(failure, { pasted: pasted.url, assistant: pasted.assistant })
