import Stack from "@mui/material/Stack"
import { EventColorChip, StatusBadge } from "@/design/components"
import { EVENT_TYPE_LABELS } from "../../business/eventStyle"
import type { WorkspaceEvent } from "../../types"

/** Type, cancellation and tags of a course. */
export function EventBadgesUI({ event }: { event: WorkspaceEvent }) {
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
      <EventColorChip
        label={EVENT_TYPE_LABELS[event.type]}
        color={event.color}
      />
      {event.canceled && <StatusBadge label="Annulé" tone="danger" />}
      {event.tags.map((tag, index) => (
        <EventColorChip
          key={`${tag.name}-${index}`}
          label={tag.name}
          color={tag.color}
        />
      ))}
    </Stack>
  )
}
