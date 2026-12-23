import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { cutText } from "../../business/cutText"
import { saveSyncedCalendar } from "../../business/saveSyncedCalendar"
import { useImportSchoolGroupsMutation } from "../../data/queries/calendars"
import { useWorkspaceActions } from "../../store/calendarStore"
import type { FlatSchoolGroup, FormHelpers, SchoolOption } from "../../types"
import { importErrorMessage, type CalendarAddedHandler } from "./addCalendarTab"
import {
  GroupPickerForm,
  type GroupPickerFields,
  type GroupPickerValues,
} from "./GroupPickerForm"
import { useTranslation } from "react-i18next"

/** Imports the groups picked in a school's list as one calendar. */
export function GroupImport({
  school,
  groups,
  onDone,
}: {
  school: SchoolOption
  groups: readonly FlatSchoolGroup[]
  onDone: CalendarAddedHandler
}) {
  const { t } = useTranslation("calendar")
  const actions = useWorkspaceActions()
  const mutation = useImportSchoolGroupsMutation()

  const submit = (
    values: GroupPickerValues,
    { setError }: FormHelpers<GroupPickerFields>,
  ) => {
    const picked = new Set(values.groups)
    const name =
      values.name ||
      cutText(
        groups
          .filter((group) => picked.has(group.value))
          .map((group) => group.text)
          .join(", "),
        CALENDAR_NAME_MAX_LENGTH,
      )
    mutation.mutate(
      { schoolId: school.id, groups: values.groups, name },
      {
        onSuccess: (created) => {
          try {
            const saved = saveSyncedCalendar(
              actions,
              created.token,
              created.synced,
              { name, schoolId: school.id, schoolName: school.name },
            )
            onDone(saved.calendar, saved.result)
          } catch (error) {
            setError("root", { message: importErrorMessage(error, t) })
          }
        },
        onError: (error) =>
          setError("root", { message: importErrorMessage(error, t) }),
      },
    )
  }

  return (
    <GroupPickerForm
      groups={groups}
      pending={mutation.isPending}
      onSubmit={submit}
    />
  )
}
