import Box from "@mui/material/Box"
import type { SxProps, Theme } from "@mui/material/styles"
import {
  EVENT_TYPE_LABELS,
  eventColorVars,
  eventVarsSx,
} from "../helpers/eventStyle"
import type { WorkspaceEvent } from "../types"

export type CalendarEventTileProps = {
  event: WorkspaceEvent
  /** Preformatted time range, e.g. "08:30 – 10:00". */
  timeText?: string
  /** Short block: title and time on one line. */
  compact?: boolean
  /** A banner in the all-day row. */
  allDay?: boolean
  isPast?: boolean
}

const tileSx: SxProps<Theme> = [
  eventVarsSx,
  {
    position: "relative",
    boxSizing: "border-box",
    height: "100%",
    minHeight: 0,
    overflow: "hidden",
    borderRadius: "6px",
    border: "1px solid var(--ev-border)",
    backgroundColor: "var(--ev-bg)",
    color: "var(--ev-fg)",
    paddingBlock: "3px",
    paddingInlineStart: "9px",
    paddingInlineEnd: "6px",
    fontSize: "0.75rem",
    lineHeight: 1.3,
    textAlign: "start",
    cursor: "pointer",
    transition: "filter 120ms, box-shadow 120ms",
    "&::before": {
      content: '""',
      position: "absolute",
      insetBlock: "3px",
      insetInlineStart: "3px",
      width: "3px",
      borderRadius: "3px",
      backgroundColor: "var(--ev-accent)",
    },
    "&:hover": { filter: "brightness(0.97)" },
    "&[data-past='true']": { opacity: 0.78 },
    "&[data-canceled='true'] .tc-tile-title": {
      textDecoration: "line-through",
    },
    "&[data-allday='true']": {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      paddingBlock: "2px",
    },
    "& .tc-tile-title": {
      fontWeight: 700,
      overflow: "hidden",
      textOverflow: "ellipsis",
      display: "-webkit-box",
      WebkitBoxOrient: "vertical",
      WebkitLineClamp: 3,
      overflowWrap: "break-word",
      hyphens: "auto",
    },
    "&[data-compact='true'] .tc-tile-title, &[data-allday='true'] .tc-tile-title":
      { WebkitLineClamp: 1, display: "block", whiteSpace: "nowrap" },
    "& .tc-tile-meta": {
      color: "var(--ev-fg2)",
      fontWeight: 500,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    "& .tc-tile-badge": {
      display: "inline-block",
      marginInlineEnd: "4px",
      paddingInline: "4px",
      borderRadius: "4px",
      fontSize: "0.625rem",
      fontWeight: 750,
      letterSpacing: "0.02em",
      lineHeight: "16px",
      verticalAlign: "1px",
      color: "var(--ev-bg)",
      backgroundColor: "var(--ev-accent)",
    },
  },
]

/**
 * A course block of the timed grid and the all-day row: the OKLCH event
 * appearance (tinted surface, hue-matched ink, accent stripe) through CSS
 * custom properties, so Emotion emits a single class for every tile.
 */
export function CalendarEventTile({
  event,
  timeText,
  compact = false,
  allDay = false,
  isPast = false,
}: CalendarEventTileProps) {
  const flag =
    event.type === "exam"
      ? EVENT_TYPE_LABELS.exam
      : event.canceled
        ? "Annulé"
        : null
  return (
    <Box
      className="tc-event-tile"
      data-compact={compact}
      data-allday={allDay}
      data-past={isPast}
      data-canceled={event.canceled}
      style={eventColorVars(event.color)}
      sx={tileSx}
    >
      <div className="tc-tile-title">
        {flag && <span className="tc-tile-badge">{flag}</span>}
        {event.title}
      </div>
      {!allDay && (
        <div className="tc-tile-meta">
          {timeText}
          {compact && event.location ? ` · ${event.location}` : ""}
        </div>
      )}
      {!allDay && !compact && event.location && (
        <div className="tc-tile-meta">{event.location}</div>
      )}
      {allDay && event.location && (
        <div className="tc-tile-meta">{event.location}</div>
      )}
    </Box>
  )
}
