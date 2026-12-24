import { saveSyncedCalendar } from "../../business/saveSyncedCalendar"
import { useCreateCalendarMutation } from "../../data/queries/calendars"
import type { CreatedCalendar, FormHelpers, SchoolOption } from "../../types"
import { importErrorMessage, type CalendarAddedHandler } from "./addCalendarTab"
import { IcalForm, type IcalFormFields, type IcalFormValues } from "./IcalForm"
import { useImportTarget } from "./replacedCalendar"
import { useTranslation } from "react-i18next"

/** Imports a calendar from an iCal link, optionally for a picked school. */
export function IcalImport({
  onDone,
  school,
}: {
  onDone: CalendarAddedHandler
  school?: SchoolOption
}) {
  const { t } = useTranslation("calendar")
  const mutation = useCreateCalendarMutation()
  const { replaced, actions } = useImportTarget()
  const schoolId = school?.id ?? replaced?.schoolId
  const schoolName = school?.name ?? replaced?.schoolName

  const submit = (
    values: IcalFormValues,
    { setError }: FormHelpers<IcalFormFields>,
  ) => {
    const name = replaced?.name ?? (values.name || undefined)
    const save = async (created: CreatedCalendar) => {
      try {
        const saved = await saveSyncedCalendar(
          actions,
          created.token,
          created.synced,
          {
            name,
            color: values.color,
            schoolId,
            schoolName,
          },
        )
        if (saved) onDone(saved.calendar, saved.result, saved.undo)
      } catch (error) {
        setError("root", { message: importErrorMessage(error, t) })
      }
    }
    mutation.mutate(
      { url: values.url, name, ...(schoolId ? { schoolId } : {}) },
      {
        onSuccess: (created) => void save(created),
        onError: (error) =>
          setError("root", { message: importErrorMessage(error, t) }),
      },
    )
  }

  return (
    <IcalForm
      autoFocus={!school}
      linkOnly={replaced !== null}
      pending={mutation.isPending}
      onSubmit={submit}
    />
  )
}
