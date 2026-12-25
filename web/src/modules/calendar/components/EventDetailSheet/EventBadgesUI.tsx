import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { EventColorChip, StatusBadge } from "@timecalendar/design/components"
import type { WorkspaceEvent } from "../../types"

/** Type, cancellation and tags of a course. */
export function EventBadgesUI({ event }: { event: WorkspaceEvent }) {
  const { t } = useTranslation("calendar")
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
      <EventColorChip
        label={t(`eventTypes.${event.type}`)}
        color={event.color}
      />
      {event.canceled && (
        <StatusBadge label={t("event.canceled")} tone="danger" />
      )}
      {event.isHidden && <StatusBadge label={t("tasks.hidden")} />}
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
