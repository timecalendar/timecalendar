import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded"
import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded"
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded"
import EventRounded from "@mui/icons-material/EventRounded"
import NotesRounded from "@mui/icons-material/NotesRounded"
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { toast } from "sonner"
import {
  AppButton,
  EventColorChip,
  ResponsiveSheet,
  StatusBadge,
} from "@/design/components"
import {
  eventInterval,
  formatDuration,
  formatLongDate,
  formatTimeRange,
} from "../helpers/dateHelpers"
import {
  EVENT_TYPE_LABELS,
  eventColorVars,
  eventVarsSx,
} from "../helpers/eventStyle"
import { exportIcs } from "../helpers/exportIcs"
import type { WorkspaceEvent } from "../types"
import { LinkifiedText } from "./LinkifiedText"

export type EventDetailSheetProps = {
  /** Kept after closing so the sheet does not empty during its exit. */
  event: WorkspaceEvent | null
  open: boolean
  onClose: () => void
}

function DetailRow({
  icon,
  children,
}: {
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <Stack direction="row" spacing={3} sx={{ alignItems: "flex-start" }}>
      <Box
        aria-hidden
        sx={{
          display: "flex",
          color: "text.secondary",
          pt: "2px",
          "& > svg": { fontSize: 20 },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Stack>
  )
}

async function copyToClipboard(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success(`${label} copiée`)
  } catch {
    toast.error("Impossible de copier dans le presse-papiers")
  }
}

/** The details of one course, a dialog on desktop and a bottom sheet on phones. */
export function EventDetailSheet({
  event,
  open,
  onClose,
}: EventDetailSheetProps) {
  return (
    <ResponsiveSheet
      open={open && event !== null}
      onClose={onClose}
      width={460}
      actions={
        event ? (
          <AppButton
            variant="soft"
            startIcon={<CalendarMonthRounded />}
            onClick={() =>
              exportIcs([event], {
                name: event.calendarName,
                filename: event.title,
              })
            }
          >
            Ajouter au calendrier (.ics)
          </AppButton>
        ) : undefined
      }
      title={
        event ? (
          <Stack direction="row" spacing={3} sx={{ alignItems: "stretch" }}>
            <Box
              aria-hidden
              style={eventColorVars(event.color)}
              sx={[
                eventVarsSx,
                {
                  width: 5,
                  flexShrink: 0,
                  borderRadius: 999,
                  backgroundColor: "var(--ev-accent)",
                },
              ]}
            />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                component="span"
                variant="h3"
                sx={{
                  display: "block",
                  textDecoration: event.canceled ? "line-through" : undefined,
                  overflowWrap: "anywhere",
                }}
              >
                {event.title}
              </Typography>
            </Box>
          </Stack>
        ) : (
          ""
        )
      }
    >
      {event && <EventDetailBody event={event} />}
    </ResponsiveSheet>
  )
}

function EventDetailBody({ event }: { event: WorkspaceEvent }) {
  const { start, end } = eventInterval(event)
  const lastDay = new Date(end.getTime() - 1)
  const multiDay = start.toDateString() !== lastDay.toDateString()
  return (
    <Stack spacing={4} sx={{ pb: 2 }}>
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

      <DetailRow icon={<AccessTimeRounded />}>
        <Typography sx={{ fontWeight: 600 }}>
          {multiDay
            ? `${formatLongDate(start)} – ${formatLongDate(lastDay)}`
            : formatLongDate(start)}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {event.allDay
            ? "Toute la journée"
            : `${formatTimeRange(start, end)} · ${formatDuration(start, end)}`}
        </Typography>
      </DetailRow>

      {event.location && (
        <DetailRow icon={<PlaceOutlined />}>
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
        </DetailRow>
      )}

      {event.teachers.length > 0 && (
        <DetailRow icon={<PersonOutlineRounded />}>
          <Typography>{event.teachers.join(", ")}</Typography>
        </DetailRow>
      )}

      {event.description && (
        <DetailRow icon={<NotesRounded />}>
          <Typography
            variant="body2"
            component="div"
            sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}
          >
            <LinkifiedText text={event.description} />
          </Typography>
        </DetailRow>
      )}

      <DetailRow icon={<EventRounded />}>
        <EventColorChip
          label={event.calendarName}
          color={event.calendarColor}
        />
      </DetailRow>
    </Stack>
  )
}
