import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { EventColorChip, StatusBadge } from "@timecalendar/design/components"
import type { WorkspaceEvent } from "../../types"

/**
 * Type, cancellation and tags of a course, under its title. The type is quiet: the
 * bar next to the title already has the colour.
 */
export function EventBadgesUI({ event }: { event: WorkspaceEvent }) {
  const { t } = useTranslation("calendar")
  return (
    <Stack
      direction="row"
      spacing={2}
      useFlexGap
      // After the column of the icons, like every text of the sheet.
      sx={{ flexWrap: "wrap", pl: 8 }}
    >
      <StatusBadge label={t(`eventTypes.${event.type}`)} />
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
