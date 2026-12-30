import { memo } from "react"
import Box from "@mui/material/Box"
import type { SxProps, Theme } from "@mui/material/styles"
import { RepeatSymbol } from "@timecalendar/design/components"
import { eventColorVars, eventVarsSx } from "../business/eventStyle"
import type { WorkspaceEvent } from "../types"
import { TaskCountUI } from "./Tasks/TaskCountUI"
import { useTranslation } from "react-i18next"

export type CalendarEventTileUIProps = {
  event: WorkspaceEvent
  /** Preformatted time range, e.g. "08:30 – 10:00". */
  timeText?: string
  /** Short block: title and time on one line. */
  compact?: boolean
  /** A banner in the all-day row. */
  allDay?: boolean
  isPast?: boolean
}

/** The height of a line: 0.75rem of text at 1.3. */
const LINE = "0.975rem"
/** The room of the repeat symbol, at the end of the first line. */
const REPEAT_ROOM = "1.125rem"

const tileSx: SxProps<Theme> = [
  eventVarsSx,
  {
    position: "relative",
    boxSizing: "border-box",
    // The grid puts a short event in a row, where nothing else gives it a width.
    width: "100%",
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
    // Past courses fade by colour, not opacity: their text keeps its contrast.
    "&[data-past='true']": { filter: "saturate(0.55)" },
    "&[data-past='true']:hover": { filter: "saturate(0.55) brightness(0.97)" },
    "&[data-past='true']::before": { opacity: 0.55 },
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
    "&[data-allday='true'] .tc-tile-tasks": { flexShrink: 0 },
    // A timed class draws whole lines only: its title, its time, then its tasks
    // and its place while there is room.
    "&[data-allday='false']": { containerType: "size" },
    "& .tc-tile-lines": {
      display: "flex",
      flexWrap: "wrap",
      alignContent: "flex-start",
      columnGap: "6px",
      height: "100%",
      maxHeight: `round(down, 100%, ${LINE})`,
      overflow: "hidden",
    },
    "& .tc-tile-lines > *": { minWidth: 0, maxWidth: "100%" },
    "& .tc-tile-lines > .tc-tile-meta": { height: LINE },
    // A narrow column shows when it starts, not half of when it ends.
    "& .tc-tile-lines > .tc-tile-time": { whiteSpace: "normal" },
    "& .tc-tile-time > span": { whiteSpace: "nowrap" },
    "& .tc-tile-lines > .tc-tile-tasks": {
      display: "flex",
      alignItems: "center",
    },
    "&[data-compact='false'] .tc-tile-lines > .tc-tile-title, &[data-compact='false'] .tc-tile-lines > .tc-tile-place":
      { flexBasis: "100%" },
    // The title leaves a line to the time.
    [`@container (max-height: calc(3.9 * ${LINE}))`]: {
      "& .tc-tile-title": { WebkitLineClamp: 2 },
    },
    [`@container (max-height: calc(2.9 * ${LINE}))`]: {
      "& .tc-tile-title": { WebkitLineClamp: 1 },
    },
    "& .tc-tile-repeat": {
      position: "absolute",
      insetBlockStart: "4px",
      insetInlineEnd: "4px",
      fontSize: "0.875rem",
    },
    "&[data-repeats='true'][data-compact='false'] .tc-tile-title, &[data-repeats='true'][data-compact='true'] .tc-tile-lines":
      { paddingInlineEnd: REPEAT_ROOM },
    // Lower than a line, such as half an hour: the title alone, in the middle.
    [`@container (max-height: calc(0.99 * ${LINE}))`]: {
      "& .tc-tile-lines": {
        minHeight: LINE,
        marginBlockStart: `calc((100cqh - ${LINE}) / 2)`,
      },
    },
    // Too small for the title and the symbol: the title keeps the room.
    [`@container (max-width: 5rem) or (max-height: calc(0.99 * ${LINE}))`]: {
      "& .tc-tile-repeat > svg": { display: "none" },
      "&[data-repeats='true'][data-compact] .tc-tile-title, &[data-repeats='true'][data-compact] .tc-tile-lines":
        { paddingInlineEnd: 0 },
    },
    "& .tc-tile-badge": {
      display: "inline-block",
      marginInlineEnd: "4px",
      paddingInline: "4px",
      borderRadius: "4px",
      fontSize: "0.625rem",
      fontWeight: 750,
      letterSpacing: "0.02em",
      // Never higher than the line it is in.
      lineHeight: "13px",
      verticalAlign: "1px",
      // Surface on ink: the appearance guarantees ≥ 4.5:1 for this pair, not
      // for the accent (only 3:1 against the canvas).
      color: "var(--ev-bg)",
      backgroundColor: "var(--ev-fg)",
    },
  },
]

/**
 * A course block of the timed grid and the all-day row: the OKLCH event
 * appearance (tinted surface, hue-matched ink, accent stripe) through CSS
 * custom properties, so Emotion emits a single class for every tile.
 */
export const CalendarEventTileUI = memo(function CalendarEventTileUI({
  event,
  timeText,
  compact = false,
  allDay = false,
  isPast = false,
}: CalendarEventTileUIProps) {
  const { t } = useTranslation("calendar")
  const flag =
    event.type === "exam"
      ? t("eventTypes.exam")
      : event.canceled
        ? t("event.canceled")
        : null
  const [start, end] = timeText?.split(" – ") ?? []
  const title = (
    <div className="tc-tile-title">
      {flag && <span className="tc-tile-badge">{flag}</span>}
      {event.title}
    </div>
  )
  const tasks = event.taskCount && (
    <div className="tc-tile-meta tc-tile-tasks">
      <TaskCountUI count={event.taskCount} />
    </div>
  )
  return (
    <Box
      className="tc-event-tile"
      data-compact={compact}
      data-allday={allDay}
      data-past={isPast}
      data-canceled={event.canceled}
      data-repeats={event.repeat !== undefined}
      style={eventColorVars(event.color)}
      sx={tileSx}
    >
      {allDay ? (
        <>
          {title}
          {tasks}
          {event.location && (
            <div className="tc-tile-meta">{event.location}</div>
          )}
        </>
      ) : (
        <div className="tc-tile-lines">
          {title}
          {event.repeat && (
            <RepeatSymbol
              className="tc-tile-repeat"
              label={t("personalEvents.repeat.repeats")}
            />
          )}
          <div className="tc-tile-meta tc-tile-time">
            {start} {end && <span>– {end}</span>}
          </div>
          {tasks}
          {event.location && (
            <div className="tc-tile-meta tc-tile-place">{event.location}</div>
          )}
        </div>
      )}
    </Box>
  )
})
