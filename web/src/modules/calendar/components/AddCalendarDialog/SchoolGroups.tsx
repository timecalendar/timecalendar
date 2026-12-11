import { useMemo } from "react"
import { flattenSchoolGroups } from "../../data/mappers/schools"
import { useSchoolGroupsQuery } from "../../data/queries/calendars"
import type { SchoolOption } from "../../types"
import type { CalendarAddedHandler } from "./addCalendarTab"
import { AssistantFallback } from "./AssistantFallback"
import { GroupImport } from "./GroupImport"

/** The school's group picker, or the export assistant when it lists none. */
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
    <AssistantFallback school={school} onDone={onDone} />
  )
}
