import Stack from "@mui/material/Stack"
import type { SchoolOption } from "../../types"
import { ASSISTANT_LABELS, type CalendarAddedHandler } from "./addCalendarTab"
import { AssistantHintUI } from "./AssistantHintUI"
import { IcalImport } from "./IcalImport"

/** A school without a group listing: the export assistant, then an iCal link. */
export function AssistantFallback({
  school,
  onDone,
}: {
  school: SchoolOption
  onDone: CalendarAddedHandler
}) {
  const assistantHref = `/assistants?${new URLSearchParams({
    schoolId: school.id,
    schoolName: school.name,
  }).toString()}`
  return (
    <Stack spacing={4}>
      <AssistantHintUI
        tool={ASSISTANT_LABELS[school.assistantSlug]}
        href={assistantHref}
      />
      <IcalImport onDone={onDone} school={school} />
    </Stack>
  )
}
