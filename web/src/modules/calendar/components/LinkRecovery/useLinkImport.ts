import { useTranslation } from "react-i18next"
import { saveSyncedCalendar } from "../../business/saveSyncedCalendar"
import { useCreateCalendarMutation } from "../../data/queries/calendars"
import type { CreatedCalendar } from "../../types"
import {
  importErrorMessage,
  type CalendarAddedHandler,
} from "../AddCalendarDialog/addCalendarTab"
import { useImportTarget } from "../AddCalendarDialog/replacedCalendar"
import type { FailedImport, PastedCalendar } from "./failedImport"

/** Tries a pasted link and saves its calendar. The first try and each repair use it. */
export function useLinkImport({
  onDone,
  onFailed,
  onError,
}: {
  onDone: CalendarAddedHandler
  onFailed: (failed: FailedImport) => void
  /** A problem of TimeCalendar or of the network, that says nothing of the link. */
  onError: (message: string) => void
}) {
  const { t } = useTranslation("calendar")
  const mutation = useCreateCalendarMutation()
  const { replaced, actions } = useImportTarget()

  const save = async (created: CreatedCalendar, pasted: PastedCalendar) => {
    try {
      const saved = await saveSyncedCalendar(
        actions,
        created.token,
        created.synced,
        {
          name: replaced?.name ?? (pasted.name || undefined),
          color: pasted.color,
          schoolId: pasted.schoolId ?? replaced?.schoolId,
          schoolName: pasted.schoolName ?? replaced?.schoolName,
        },
      )
      if (saved) onDone(saved.calendar, saved.result, saved.undo)
    } catch (error) {
      onError(importErrorMessage(error, t))
    }
  }

  const start = (pasted: PastedCalendar, previous?: FailedImport) => {
    const name = replaced?.name ?? (pasted.name || undefined)
    const schoolId = pasted.schoolId ?? replaced?.schoolId
    mutation.mutate(
      {
        url: pasted.url,
        name,
        ...(schoolId ? { schoolId } : {}),
        ...(previous ? { firstFailure: previous.firstFailure } : {}),
      },
      {
        onSuccess: ({ created, failure }) => {
          if (created) return void save(created, pasted)
          onFailed({
            pasted,
            failure,
            firstFailure: previous?.firstFailure ?? failure.reason,
            repeats:
              previous?.failure.reason === failure.reason
                ? previous.repeats + 1
                : 0,
          })
        },
        onError: (error) => onError(importErrorMessage(error, t)),
      },
    )
  }

  return { start, pending: mutation.isPending }
}
