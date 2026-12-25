import { useMemo } from "react"
import { flattenSchoolGroups } from "../../data/mappers/schools"
import { useSchoolGroupsQuery } from "../../data/queries/calendars"
import type { SchoolOption } from "../../types"
import type { CalendarAddedHandler } from "./addCalendarTab"
import { GroupImport } from "./GroupImport"
import { IcalImport } from "./IcalImport"

/** The school's group picker, or the steps to its iCal link when it lists none. */
export function SchoolGroups({
  school,
  onDone,
}: {
  school: SchoolOption
  onDone: CalendarAddedHandler
}) {
  const { data: groups } = useSchoolGroupsQuery(school.id)
  const flat = useMemo(() => flattenSchoolGroups(groups), [groups])
  return flat.length > 0 ? (
    <GroupImport school={school} groups={flat} onDone={onDone} />
  ) : (
    <IcalImport school={school} onDone={onDone} />
  )
}
