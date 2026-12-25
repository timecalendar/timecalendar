import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded"
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded"
import EditOutlined from "@mui/icons-material/EditOutlined"
import NotesRounded from "@mui/icons-material/NotesRounded"
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import StickyNote2Outlined from "@mui/icons-material/StickyNote2Outlined"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"
import { DetailRow, RepeatRow } from "@timecalendar/design/components"
import { useCopy } from "@/lib/useCopy"
import { repeatText } from "../../business/repeatWords"
import {
  eventInterval,
  formatDuration,
  formatLongDate,
  formatTimeRange,
} from "../../business/dateHelpers"
import type { WorkspaceEvent } from "../../types"
import { LinkifiedTextUI } from "../LinkifiedTextUI"

const longTextSx = { whiteSpace: "pre-line", overflowWrap: "anywhere" }

export type EventInfoRowsUIProps = {
  event: WorkspaceEvent
  /** Opens the subject editor from the subject note. */
  onEditSubject?: () => void
  /** On a phone, the end of a rule has a short month. */
  isNarrow?: boolean
}

/** When, where, who, the subject note and the description of a course. */
export function EventInfoRowsUI({
  event,
  onEditSubject,
  isNarrow = false,
}: EventInfoRowsUIProps) {
  const { t, i18n } = useTranslation("calendar")
  const copyText = useCopy()
  const { start, end } = eventInterval(event)
  const lastDay = new Date(end.getTime() - 1)
  const place = event.location ?? ""
  const copy = event.personalId
    ? {
        tooltip: t("personalEvents.copyPlace"),
        label: t("personalEvents.copyPlaceLabel", { place }),
        done: t("personalEvents.placeCopied"),
      }
    : {
        tooltip: t("details.copyRoom"),
        label: t("details.copyRoomLabel", { room: place }),
        done: t("details.roomCopied"),
      }
  const multiDay = start.toDateString() !== lastDay.toDateString()
  const { repeat } = event
  return (
    <>
      <DetailRow icon={<AccessTimeRounded />}>
        <Typography sx={{ fontWeight: 600 }}>
          {multiDay
            ? `${formatLongDate(start)} – ${formatLongDate(lastDay)}`
            : formatLongDate(start)}
        </Typography>
        <Typography sx={{ fontWeight: 600 }}>
          {event.allDay ? (
            t("details.allDay")
          ) : (
            <>
              {formatTimeRange(start, end)}{" "}
              <Typography
                component="span"
                variant="body2"
                sx={{ color: "text.secondary" }}
              >
                ({formatDuration(start, end)})
              </Typography>
            </>
          )}
        </Typography>
      </DetailRow>
      {repeat && (
        <RepeatRow
          text={repeatText(t, i18n.language, repeat.rule, {
            isShort: isNarrow,
          })}
          note={
            repeat.isChanged ? t("personalEvents.repeat.changed") : undefined
          }
        />
      )}

      {event.location && (
        <DetailRow icon={<PlaceOutlined />}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              {event.location}
            </Typography>
            <Tooltip title={copy.tooltip}>
              <IconButton
                size="small"
                aria-label={copy.label}
                sx={{ width: 36, height: 36, my: -1.5 }}
                onClick={() =>
                  void copyText(place, {
                    success: copy.done,
                    error: t("details.copyFailed"),
                  })
                }
              >
                <ContentCopyRounded sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </DetailRow>
      )}

      {event.teachers.length > 0 && (
        <DetailRow icon={<PersonOutlineRounded />}>
          <Typography>{event.teachers.join(", ")}</Typography>
        </DetailRow>
      )}

      {event.subjectNote?.trim() && (
        <DetailRow icon={<StickyNote2Outlined />}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
            <Box
              data-testid="event-subject-note"
              onClick={
                onEditSubject
                  ? (e: MouseEvent<HTMLElement>) => {
                      // A link in the note opens the link, not the editor.
                      if (!(e.target as HTMLElement).closest("a"))
                        onEditSubject()
                    }
                  : undefined
              }
              sx={{
                flex: 1,
                minWidth: 0,
                cursor: onEditSubject ? "pointer" : undefined,
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: "text.secondary", display: "block", mb: 0.25 }}
              >
                {t("details.subjectNote")}
              </Typography>
              <Typography variant="body2" component="div" sx={longTextSx}>
                <LinkifiedTextUI text={event.subjectNote.trim()} />
              </Typography>
            </Box>
            {onEditSubject && (
              <Tooltip title={t("details.editNote")}>
                <IconButton
                  size="small"
                  aria-label={t("details.editNote")}
                  onClick={onEditSubject}
                >
                  <EditOutlined sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </DetailRow>
      )}

      {event.description && (
        <DetailRow icon={<NotesRounded />}>
          <Typography variant="body2" component="div" sx={longTextSx}>
            <LinkifiedTextUI text={event.description} />
          </Typography>
        </DetailRow>
      )}
    </>
  )
}
