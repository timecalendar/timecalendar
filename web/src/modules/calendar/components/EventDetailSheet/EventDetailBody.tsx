import EventRounded from "@mui/icons-material/EventRounded"
import Stack from "@mui/material/Stack"
import { EventColorChip } from "@timecalendar/design/components"
import type { WorkspaceEvent } from "../../types"
import { CustomizeSubjectButtonUI } from "./CustomizeSubjectButtonUI"
import { DetailRowUI } from "./DetailRowUI"
import { EventBadgesUI } from "./EventBadgesUI"
import { EventInfoRowsUI } from "./EventInfoRowsUI"

export type EventDetailBodyProps = {
  event: WorkspaceEvent
  onCustomizeSubject?: (event: WorkspaceEvent) => void
}

/** Everything known about one course, plus its subject shortcut. */
export function EventDetailBody({
  event,
  onCustomizeSubject,
}: EventDetailBodyProps) {
  return (
    <Stack spacing={4} sx={{ pb: 2 }}>
      <EventBadgesUI event={event} />
      <EventInfoRowsUI event={event} />
      {onCustomizeSubject && (
        <CustomizeSubjectButtonUI
          color={event.color}
          onClick={() => onCustomizeSubject(event)}
        />
      )}
      <DetailRowUI icon={<EventRounded />}>
        <EventColorChip
          label={event.calendarName}
          color={event.calendarColor}
        />
      </DetailRowUI>
    </Stack>
  )
}
