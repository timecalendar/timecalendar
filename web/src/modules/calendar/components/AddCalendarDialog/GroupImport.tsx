import { isLoginCode } from "@timecalendar/client-core/import-recovery"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { useRef } from "react"
import { cutText } from "../../business/cutText"
import type { FlatSchoolGroup, FormHelpers, SchoolOption } from "../../types"
import { useLinkImport } from "../LinkRecovery/useLinkImport"
import type { CalendarAddedHandler } from "./addCalendarTab"
import {
  GroupPickerForm,
  type GroupPickerFields,
  type GroupPickerValues,
} from "./GroupPickerForm"
import { useImportTarget } from "./replacedCalendar"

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
  const { replaced } = useImportTarget()
  const form = useRef<FormHelpers<GroupPickerFields>>(null)
  const { start, pending } = useLinkImport({
    onDone,
    onError: (message) => form.current?.setError("root", { message }),
  })

  const submit = (
    values: GroupPickerValues,
    helpers: FormHelpers<GroupPickerFields>,
  ) => {
    form.current = helpers
    // The form stays behind the recovery step.
    if (isLoginCode(values.name))
      helpers.reset((typed) => ({ ...typed, name: "" }))
    const picked = new Set(values.groups)
    const names = groups
      .filter((group) => picked.has(group.value))
      .map((group) => group.text)
      .join(", ")
    void start({
      url: "",
      groups: values.groups,
      name: values.name || cutText(names, CALENDAR_NAME_MAX_LENGTH),
      schoolId: school.id,
      schoolName: school.name,
      assistant: school.assistantSlug,
    })
  }

  return (
    <GroupPickerForm
      groups={groups}
      pending={pending}
      groupsOnly={replaced !== null}
      onSubmit={submit}
    />
  )
}
