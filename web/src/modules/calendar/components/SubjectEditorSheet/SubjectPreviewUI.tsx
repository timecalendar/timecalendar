import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import type { WorkspaceEvent } from "../../types"
import { CalendarEventTileUI } from "../CalendarEventTileUI"
import { eventTileHostSx } from "../eventTileSx"

/** The course tile as the calendar will draw it. */
export function SubjectPreviewUI({ event }: { event: WorkspaceEvent }) {
  const { t } = useTranslation("calendar")
  const labels = useMemo(
    () => ({
      exam: t("eventTypes.exam"),
      canceled: t("event.canceled"),
      repeats: t("personalEvents.repeat.repeats"),
    }),
    [t],
  )
  return (
    <Box>
      <Typography
        variant="label"
        component="p"
        sx={{ mb: 1.5, color: "text.secondary" }}
      >
        {t("subjects.editor.preview")}
      </Typography>
      <Box
        sx={(theme) => ({
          ...eventTileHostSx(theme),
          height: 68,
          pointerEvents: "none",
        })}
        aria-hidden
      >
        <CalendarEventTileUI
          event={event}
          timeText="09:00 – 11:00"
          labels={labels}
        />
      </Box>
    </Box>
  )
}
