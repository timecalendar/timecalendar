import { saveSyncedCalendar } from "../../business/saveSyncedCalendar"
import { useSharedCalendarMutation } from "../../data/queries/calendars"
import { useWorkspaceActions } from "../../store/calendarStore"
import type { FormHelpers } from "../../types"
import { importErrorMessage, type CalendarAddedHandler } from "./addCalendarTab"
import {
  SharedForm,
  type SharedFormFields,
  type SharedFormValues,
} from "./SharedForm"

/** Adds a calendar a classmate shared (a `/c/<token>` link or its code). */
export function SharedImport({
  onDone,
  initialValue,
}: {
  onDone: CalendarAddedHandler
  initialValue: string
}) {
  const actions = useWorkspaceActions()
  const mutation = useSharedCalendarMutation()

  const submit = (
    { token }: SharedFormValues,
    { setError }: FormHelpers<SharedFormFields>,
  ) =>
    mutation.mutate(token, {
      onSuccess: (synced) => {
        try {
          const saved = saveSyncedCalendar(actions, token, [synced])
          onDone(saved.calendar, saved.result)
        } catch (error) {
          setError("root", { message: importErrorMessage(error) })
        }
      },
      onError: (error) =>
        setError("root", { message: importErrorMessage(error) }),
    })

  return (
    <SharedForm
      initialValue={initialValue}
      pending={mutation.isPending}
      onSubmit={submit}
    />
  )
}
