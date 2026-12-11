import { saveSyncedCalendar } from "../../business/saveSyncedCalendar"
import { useCreateCalendarMutation } from "../../data/queries/calendars"
import { useWorkspaceActions } from "../../store/calendarStore"
import type { FormHelpers, SchoolOption } from "../../types"
import { importErrorMessage, type CalendarAddedHandler } from "./addCalendarTab"
import { IcalForm, type IcalFormFields, type IcalFormValues } from "./IcalForm"

/** Imports a calendar from an iCal link, optionally for a picked school. */
export function IcalImport({
  onDone,
  school,
}: {
  onDone: CalendarAddedHandler
  school?: SchoolOption
}) {
  const actions = useWorkspaceActions()
  const mutation = useCreateCalendarMutation()

  const submit = (
    values: IcalFormValues,
    { setError }: FormHelpers<IcalFormFields>,
  ) => {
    const name = values.name || undefined
    mutation.mutate(
      { url: values.url, name, ...(school ? { schoolId: school.id } : {}) },
      {
        onSuccess: (created) => {
          try {
            const saved = saveSyncedCalendar(
              actions,
              created.token,
              created.synced,
              {
                name,
                color: values.color,
                schoolId: school?.id,
                schoolName: school?.name,
              },
            )
            onDone(saved.calendar, saved.result)
          } catch (error) {
            setError("root", { message: importErrorMessage(error) })
          }
        },
        onError: (error) =>
          setError("root", { message: importErrorMessage(error) }),
      },
    )
  }

  return (
    <IcalForm
      autoFocus={!school}
      pending={mutation.isPending}
      onSubmit={submit}
    />
  )
}
