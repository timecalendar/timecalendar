import { isSecret } from "@timecalendar/client-core/import-recovery"
import { use, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { saveSyncedCalendar } from "../../business/saveSyncedCalendar"
import { useImportCalendarMutation } from "../../data/queries/calendars"
import type { CreatedCalendar } from "../../types"
import {
  importErrorMessage,
  type CalendarAddedHandler,
} from "../AddCalendarDialog/addCalendarTab"
import { useImportTarget } from "../AddCalendarDialog/replacedCalendar"
import {
  type FailedImport,
  FailedImportContext,
  type PastedCalendar,
} from "./failedImport"

/** True once the student left: what comes later is about a closed dialog. */
function useIsGone() {
  const isGone = useRef(false)
  useEffect(() => {
    isGone.current = false
    return () => {
      isGone.current = true
    }
  }, [])
  return isGone
}

/** Tries a link and saves its calendar. The first try and each repair use it. */
export function useLinkImport({
  onDone,
  onFailed,
  onError,
}: {
  onDone: CalendarAddedHandler
  onFailed?: (failed: FailedImport) => void
  /** A problem of TimeCalendar or of the network, that says nothing of the link. */
  onError: (message: string) => void
}) {
  const { t } = useTranslation("calendar")
  const mutation = useImportCalendarMutation()
  const { replaced, actions } = useImportTarget()
  const { last, onFailed: openRecovery } = use(FailedImportContext)
  const isGone = useIsGone()
  const [saving, setSaving] = useState(false)

  const save = async (
    created: CreatedCalendar,
    { name, color, schoolId, schoolName }: PastedCalendar,
  ) => {
    setSaving(true)
    try {
      const saved = await saveSyncedCalendar(
        actions,
        created.token,
        created.synced,
        { name: name || undefined, color, schoolId, schoolName },
      )
      if (saved && !isGone.current)
        onDone(saved.calendar, saved.result, saved.undo)
    } catch (error) {
      onError(importErrorMessage(error, t))
    } finally {
      setSaving(false)
    }
  }

  const start = (given: PastedCalendar) => {
    // A calendar added again keeps its name and its school.
    const pasted = {
      ...given,
      name: replaced?.name ?? given.name,
      schoolId: given.schoolId ?? replaced?.schoolId,
      schoolName: given.schoolName ?? replaced?.schoolName,
    }
    const { url, groups, name, schoolId } = pasted
    mutation.mutate(
      {
        url,
        groups: groups && schoolId ? { schoolId, values: groups } : undefined,
        name: name || undefined,
        ...(schoolId ? { schoolId } : {}),
        ...(last ? { firstFailure: last.firstFailure } : {}),
      },
      {
        onSuccess: ({ url: tried, created, failure }) => {
          if (created) return void save(created, pasted)
          // It also lets go of the link, which can be a login code.
          mutation.reset()
          const failed: FailedImport = {
            pasted: {
              ...pasted,
              url: isSecret(failure.reason) ? "" : tried,
            },
            failure,
            firstFailure: last?.firstFailure ?? failure.reason,
            failedBefore: last ? last.failedBefore + 1 : 0,
            repeats:
              last?.failure.reason === failure.reason ? last.repeats + 1 : 0,
          }
          onFailed?.(failed)
          openRecovery(failed)
        },
        onError: (error) => onError(importErrorMessage(error, t)),
      },
    )
  }

  return { start, pending: mutation.isPending || saving }
}
