import EventRounded from "@mui/icons-material/EventRounded"
import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"
import { EventColorChip } from "@timecalendar/design/components"
import type { WorkspaceEvent } from "../../types"
import { DetailRowUI } from "./DetailRowUI"
import { EventBadgesUI } from "./EventBadgesUI"
import { EventInfoRowsUI } from "./EventInfoRowsUI"

export type EventDetailBodyProps = {
  event: WorkspaceEvent
  /** Opens the subject editor from the subject note. */
  onEditSubject?: () => void
  /** Its tasks. */
  tasks?: ReactNode
}

/** Everything known about one course. */
export function EventDetailBody({
  event,
  onEditSubject,
  tasks,
}: EventDetailBodyProps) {
  return (
    <Stack spacing={4} sx={{ pb: 2 }}>
      <EventBadgesUI event={event} />
      <EventInfoRowsUI event={event} onEditSubject={onEditSubject} />
      <DetailRowUI icon={<EventRounded />}>
        <EventColorChip
          label={event.calendarName}
          color={event.calendarColor}
        />
      </DetailRowUI>
      {tasks}
    </Stack>
  )
}
