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
  const actions = useWorkspaceActions()
  const mutation = useImportSchoolGroupsMutation()

  const submit = (
    values: GroupPickerValues,
    { setError }: FormHelpers<GroupPickerFields>,
  ) => {
    const picked = new Set(values.groups)
    const name =
      values.name ||
      groups
        .filter((group) => picked.has(group.value))
        .map((group) => group.text)
        .join(", ")
        .slice(0, 120)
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
            setError("root", { message: importErrorMessage(error) })
          }
        },
        onError: (error) =>
          setError("root", { message: importErrorMessage(error) }),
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
