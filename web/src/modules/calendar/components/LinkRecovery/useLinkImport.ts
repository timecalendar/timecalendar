import {
  type ImportFailure,
  isLoginCode,
  isSecret,
  LOGIN_CODE_FAILURE,
} from "@timecalendar/client-core/import-recovery"
import { use, useState } from "react"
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
import { useIsGone } from "./useIsGone"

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

  const explain = (
    pasted: PastedCalendar,
    tried: string,
    failure: ImportFailure,
  ) => {
    const { reason } = failure
    const failed: FailedImport = {
      pasted: { ...pasted, url: isSecret(reason) ? "" : tried },
      failure,
      firstFailure: last?.firstFailure ?? reason,
      failedBefore: last ? last.failedBefore + 1 : 0,
      repeats: last?.failure.reason === reason ? last.repeats + 1 : 0,
    }
    onFailed?.(failed)
    openRecovery(failed)
  }

  // Awaited here and not with callbacks, which the mutation keeps with the link.
  const start = async (given: PastedCalendar) => {
    // A calendar added again keeps its name and its school.
    const name = replaced?.name ?? given.name
    const pasted = {
      ...given,
      // A login code goes nowhere, not even as a name.
      name: isLoginCode(name) ? "" : name,
      schoolId: given.schoolId ?? replaced?.schoolId,
      schoolName: given.schoolName ?? replaced?.schoolName,
    }
    const { url, groups, schoolId } = pasted
    // Not sent: without an answer, the code would stay in the form.
    if (isLoginCode(url)) return explain(pasted, "", LOGIN_CODE_FAILURE)
    try {
      const {
        url: tried,
        created,
        failure,
      } = await mutation.mutateAsync({
        url,
        groups: groups && schoolId ? { schoolId, values: groups } : undefined,
        name: pasted.name || undefined,
        ...(schoolId ? { schoolId } : {}),
        ...(last ? { firstFailure: last.firstFailure } : {}),
      })
      // Closed before the answer: the student gave up on this import.
      if (isGone.current) return
      if (created) return await save(created, pasted)
      // It lets go of the link.
      mutation.reset()
      explain(pasted, tried, failure)
    } catch (error) {
      onError(importErrorMessage(error, t))
    }
  }

  return { start, pending: mutation.isPending || saving }
}
