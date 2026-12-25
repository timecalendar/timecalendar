import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import type { SxProps, Theme } from "@mui/material/styles"
import { useTranslation } from "react-i18next"
import { RepeatSymbol } from "@timecalendar/design/components"
import { formatTime } from "../business/dateHelpers"
import { eventColorVars, eventVarsSx } from "../business/eventStyle"
import type { WorkspaceEvent } from "../types"
import { TaskCountUI } from "./Tasks/TaskCountUI"

export type AgendaEventCardUIProps = {
  event: WorkspaceEvent
  /** The part of the event on the day it is listed under. */
  start: Date
  end: Date
  onSelect: (event: WorkspaceEvent) => void
  /** "En cours" pill. */
  ongoing?: boolean
  /** Shows the calendar name (several calendars are visible). */
  showCalendar?: boolean
}

const cardSx: SxProps<Theme> = [
  eventVarsSx,
  (theme) => {
    const { palette } = theme.vars ?? theme
    return {
      position: "relative",
      display: "grid",
      gridTemplateColumns: "56px 1fr",
      gap: 3,
      width: "100%",
      textAlign: "start",
      alignItems: "start",
      fontFamily: theme.typography.fontFamily,
      paddingBlock: 2.5,
      paddingInlineStart: 4,
      paddingInlineEnd: 3,
      borderRadius: `${theme.design.radius.md}px`,
      border: "1px solid var(--ev-border)",
      backgroundColor: "var(--ev-bg)",
      color: "var(--ev-fg)",
      transition: "transform 120ms, box-shadow 120ms",
      "&::before": {
        content: '""',
        position: "absolute",
        insetBlock: 6,
        insetInlineStart: 5,
        width: 3,
        borderRadius: 3,
        backgroundColor: "var(--ev-accent)",
      },
      "&:hover": { boxShadow: palette.elevation.sm },
      "&.Mui-focusVisible": {
        outline: `2px solid ${palette.border.focus}`,
        outlineOffset: 2,
      },
      "&[data-canceled='true'] .tc-agenda-title": {
        textDecoration: "line-through",
      },
      "& .tc-agenda-time": {
        fontVariantNumeric: "tabular-nums",
        fontSize: "0.8125rem",
        fontWeight: 700,
        lineHeight: 1.4,
      },
      "& .tc-agenda-secondary": {
        color: "var(--ev-fg2)",
        fontSize: "0.8125rem",
        fontWeight: 500,
        lineHeight: 1.45,
      },
      "& .tc-agenda-title": {
        fontSize: "0.9375rem",
        fontWeight: 700,
        lineHeight: 1.35,
        overflowWrap: "anywhere",
      },
      "& .tc-agenda-repeat": {
        position: "absolute",
        insetBlockStart: 10,
        insetInlineEnd: 10,
        fontSize: "1.125rem",
        color: "var(--ev-fg2)",
      },
      "& .tc-agenda-pill": {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        paddingInline: "6px",
        borderRadius: 999,
        fontSize: "0.6875rem",
        fontWeight: 750,
        lineHeight: "18px",
        // Surface on ink: ≥ 4.5:1 by construction (the accent is only 3:1).
        color: "var(--ev-bg)",
        backgroundColor: "var(--ev-fg)",
      },
      "& .tc-agenda-room": {
        display: "inline-flex",
        alignItems: "center",
        gap: "3px",
        paddingInline: "6px",
        borderRadius: 999,
        border: "1px solid var(--ev-border)",
        fontSize: "0.75rem",
        fontWeight: 600,
        lineHeight: "18px",
        "& > svg": { fontSize: 13 },
      },
    }
  },
]

/** One course of the agenda and of the phone day timeline. */
export function AgendaEventCardUI({
  event,
  start,
  end,
  onSelect,
  ongoing = false,
  showCalendar = false,
}: AgendaEventCardUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <ButtonBase
      onClick={() => onSelect(event)}
      data-canceled={event.canceled}
      style={eventColorVars(event.color)}
      sx={cardSx}
    >
      <Box>
        {event.allDay ? (
          <div className="tc-agenda-time">{t("event.allDay")}</div>
        ) : (
          <>
            <div className="tc-agenda-time">{formatTime(start)}</div>
            <div className="tc-agenda-secondary">{formatTime(end)}</div>
          </>
        )}
      </Box>
      <Box sx={{ minWidth: 0, display: "grid", gap: 1 }}>
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 1.5,
            alignItems: "center",
            // The room of the symbol.
            ...(event.repeat && { pr: 5 }),
          }}
        >
          {ongoing && (
            <span className="tc-agenda-pill">{t("event.ongoing")}</span>
          )}
          {event.canceled && (
            <span className="tc-agenda-pill">{t("event.canceled")}</span>
          )}
          <span className="tc-agenda-secondary">
            {t(`eventTypes.${event.type}`)}
          </span>
          {event.taskCount && (
            <span className="tc-agenda-secondary">
              <TaskCountUI count={event.taskCount} />
            </span>
          )}
          {event.repeat && (
            <RepeatSymbol
              className="tc-agenda-repeat"
              label={t("personalEvents.repeat.repeats")}
            />
          )}
        </Box>
        <div className="tc-agenda-title">{event.title}</div>
        {(event.location || event.teachers.length > 0) && (
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              gap: 2,
              alignItems: "center",
            }}
          >
            {event.location && (
              <span className="tc-agenda-room">
                <PlaceOutlined aria-hidden />
                {event.location}
              </span>
            )}
            {event.teachers.length > 0 && (
              <span className="tc-agenda-secondary">
                {event.teachers.join(", ")}
              </span>
            )}
          </Box>
        )}
        {showCalendar && (
          <span className="tc-agenda-secondary">{event.calendarName}</span>
        )}
      </Box>
    </ButtonBase>
  )
}
