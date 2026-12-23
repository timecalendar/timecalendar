import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { EventColorChip, StatusBadge } from "@timecalendar/design/components"
import { ellipsize } from "../../business/cutText"
import type { WorkspaceEvent } from "../../types"

const MAX_TAGS = 30
const MAX_TAG_LENGTH = 60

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
      {event.tags.slice(0, MAX_TAGS).map((tag, index) => (
        <EventColorChip
          key={`${tag.name}-${index}`}
          label={ellipsize(tag.name, MAX_TAG_LENGTH)}
          color={tag.color}
        />
      ))}
    </Stack>
  )
}
