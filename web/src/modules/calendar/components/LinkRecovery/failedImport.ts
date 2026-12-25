import {
  type ImportFailure,
  type ImportFailureReason,
  planRecovery,
} from "@timecalendar/client-core/import-recovery"
import { createContext } from "react"

/** What the student gave for the new calendar. Kept while they repair the link. */
export type PastedCalendar = {
  /** Empty when it was a login code, which is never kept. */
  url: string
  /** Set when the student picked groups: the school made the link. */
  groups?: string[]
  name: string
  color?: string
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
  /** How many links failed before this one. */
  failedBefore: number
  /** How many times in a row this reason came back. */
  repeats: number
}

export const planOf = ({ failure, pasted }: FailedImport) =>
  planRecovery(failure, {
    assistant: pasted.assistant,
    fromGroups: pasted.groups !== undefined,
  })

/**
 * The failures of the import that this dialog is for. The last one stays when
 * the student goes back to the form, to count what the next link repairs.
 */
export const FailedImportContext = createContext<{
  last: FailedImport | null
  onFailed: (failed: FailedImport) => void
  /** False once the student closed the dialog, while it still fades away. */
  isOpen: boolean
}>({ last: null, onFailed: () => {}, isOpen: true })
