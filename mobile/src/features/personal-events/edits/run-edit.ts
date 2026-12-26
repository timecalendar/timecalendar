import type {
  AskedQuestion,
  SeenDate,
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
  /** The usual confirmation, for an event that shows once. `tasks` go with it. */
  confirmDeletion: (tasks: number) => Promise<boolean>
  /** `picked` is the answer to the question before, when the dates changed since. */
  askWhich: (
    asked: AskedQuestion,
    picked: SeriesAnswer | null,
  ) => Promise<SeriesAnswer | null>
  /** The student answered, and the edit is written now. */
  onWrite?: (() => void) | undefined
  /**
   * The request on the date as the screen shows it now: another device can write while the
   * question is open. Null when that date shows no more.
   */
  latestOf?: ((request: SeriesRequest) => SeriesRequest | null) | undefined
  /** Where the edit left the date, and where it was. */
  onMoved: (shown: SeenDate, from: SeenDate) => void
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
  {
    confirmDeletion,
    askWhich,
    onWrite,
    latestOf = (same) => same,
    onMoved,
  }: EditPrompts,
): Promise<EditOutcome> {
  const removes = deedOf(request) === "remove"
  let picked: SeriesAnswer | null = null
  let latest = latestOf(request)
  let found: Asked = askSeries(latest ?? request, zone)
  while (found.status === "asked") {
    if (!latest) return "changed"
    const { asked } = found
    if (asked.question.ask === "nothing") {
      // Never written without a word: it is not the date that the student saw.
      if (picked) return "changed"
      if (removes && !(await confirmDeletion(asked.question.tasks)))
        return "cancelled"
      picked = asked.question.answer
    } else {
      picked = await askWhich(asked, picked)
      if (!picked) return "cancelled"
    }
    latest = latestOf(request)
    if (!latest) {
      found = askSeries(request, zone)
      continue
    }
    onWrite?.()
    const result = editSeries(latest, asked, picked, zone)
    if (result.status === "saved") {
      if (result.shown) onMoved(result.shown, latest)
      return "saved"
    }
    found = result
  }
  if (found.status === "changed") return "changed"
  // Deleted elsewhere: there is nothing left to delete.
  if (removes) return "saved"
  throw new Error("The personal event is no longer there")
}
