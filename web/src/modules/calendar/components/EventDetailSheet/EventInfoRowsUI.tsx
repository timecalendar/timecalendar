import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded"
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded"
import NotesRounded from "@mui/icons-material/NotesRounded"
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import StickyNote2Outlined from "@mui/icons-material/StickyNote2Outlined"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import {
  eventInterval,
  formatDuration,
  formatLongDate,
  formatTimeRange,
} from "../../business/dateHelpers"
import type { WorkspaceEvent } from "../../types"
import { LinkifiedTextUI } from "../LinkifiedTextUI"
import { copyToClipboard } from "./copyToClipboard"
import { DetailRowUI } from "./DetailRowUI"

const longTextSx = { whiteSpace: "pre-line", overflowWrap: "anywhere" }

/** When, where, who, the subject note and the description of a course. */
export function EventInfoRowsUI({ event }: { event: WorkspaceEvent }) {
  const { start, end } = eventInterval(event)
  const lastDay = new Date(end.getTime() - 1)
  const multiDay = start.toDateString() !== lastDay.toDateString()
  return (
    <>
      <DetailRowUI icon={<AccessTimeRounded />}>
        <Typography sx={{ fontWeight: 600 }}>
          {multiDay
            ? `${formatLongDate(start)} – ${formatLongDate(lastDay)}`
            : formatLongDate(start)}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {event.allDay
            ? "Toute la journée"
            : `${formatTimeRange(start, end)} (${formatDuration(start, end)})`}
        </Typography>
      </DetailRowUI>

      {event.location && (
        <DetailRowUI icon={<PlaceOutlined />}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
              {event.location}
            </Typography>
            <Tooltip title="Copier la salle">
              <IconButton
                size="small"
                aria-label={`Copier la salle ${event.location}`}
                onClick={() =>
                  void copyToClipboard(event.location ?? "", "Salle")
                }
              >
                <ContentCopyRounded sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </DetailRowUI>
      )}

      {event.teachers.length > 0 && (
        <DetailRowUI icon={<PersonOutlineRounded />}>
          <Typography>{event.teachers.join(", ")}</Typography>
        </DetailRowUI>
      )}

      {event.subjectNote && (
        <DetailRowUI icon={<StickyNote2Outlined />}>
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", display: "block", mb: 0.25 }}
          >
            Note de la matière
          </Typography>
          <Typography variant="body2" component="div" sx={longTextSx}>
            <LinkifiedTextUI text={event.subjectNote} />
          </Typography>
        </DetailRowUI>
      )}

      {event.description && (
        <DetailRowUI icon={<NotesRounded />}>
          <Typography variant="body2" component="div" sx={longTextSx}>
            <LinkifiedTextUI text={event.description} />
          </Typography>
        </DetailRowUI>
      )}
    </>
  )
}
