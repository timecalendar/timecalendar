import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { WorkspaceEvent } from "../../types"
import { CalendarEventTileUI } from "../CalendarEventTileUI"

/** The course tile as the calendar will draw it. */
export function SubjectPreviewUI({ event }: { event: WorkspaceEvent }) {
  return (
    <Box>
      <Typography
        variant="label"
        component="p"
        sx={{ mb: 1.5, color: "text.secondary" }}
      >
        Aperçu sur le calendrier
      </Typography>
      <Box sx={{ height: 68, pointerEvents: "none" }} aria-hidden>
        <CalendarEventTileUI event={event} timeText="09:00 – 11:00" />
      </Box>
    </Box>
  )
}
