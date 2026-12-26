import type {
  AskedQuestion,
  OpenDate,
  SeriesAnswer,
  SeriesDeed,
  SeriesRequest,
} from "@timecalendar/client-core/events"

import {
  type Asked,
  askSeries,
  editSeries,
} from "@/features/personal-events/data"

/** "changed": the event is not the one that the student saw, so nothing is written. */
export type EditOutcome = "saved" | "cancelled" | "changed"

export interface EditPrompts {
  /** The usual confirmation, for an event that shows once. */
  confirmDeletion: () => Promise<boolean>
  /** `picked` is the answer to the question before, when the dates changed since. */
  askWhich: (
    asked: AskedQuestion,
    picked: SeriesAnswer | null,
  ) => Promise<SeriesAnswer | null>
  /** The student answered, and the edit is written now. */
  onWrite?: (() => void) | undefined
  /** Where the edit left the date. */
  onMoved: (shown: OpenDate) => void
}

export const deedOf = ({ edit }: SeriesRequest): SeriesDeed =>
  edit.do === "delete" ? "remove" : "change"

/**
 * Changes or deletes a date: asks which ones, when there is a choice, then writes them. The
 * question is asked again when the dates changed while it was open. Throws when the phone
 * cannot write.
 */
export async function runEdit(
  request: SeriesRequest,
  zone: string,
  { confirmDeletion, askWhich, onWrite, onMoved }: EditPrompts,
): Promise<EditOutcome> {
  const removes = deedOf(request) === "remove"
  let picked: SeriesAnswer | null = null
  let found: Asked = askSeries(request, zone)
  while (found.status === "asked") {
    const { asked } = found
    if (asked.question.ask === "nothing") {
      // Never written without a word: it is not the date that the student saw.
      if (picked) return "changed"
      if (removes && !(await confirmDeletion())) return "cancelled"
      picked = asked.question.answer
    } else {
      picked = await askWhich(asked, picked)
      if (!picked) return "cancelled"
    }
    onWrite?.()
    const result = editSeries(request, asked, picked, zone)
    if (result.status === "saved") {
      if (result.shown) onMoved(result.shown)
      return "saved"
    }
    found = result
  }
  if (found.status === "changed") return "changed"
  // Deleted elsewhere: there is nothing left to delete.
  if (removes) return "saved"
  throw new Error("The personal event is no longer there")
}
