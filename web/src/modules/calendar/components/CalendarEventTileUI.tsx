import { memo } from "react"
import { RepeatSymbol } from "@timecalendar/design/components"
import { i18n } from "@/lib/i18n"
import { eventColorVars } from "../business/eventStyle"
import type { WorkspaceEvent } from "../types"
import { TaskCountUI } from "./Tasks/TaskCountUI"

export type CalendarEventTileLabels = {
  exam: string
  canceled: string
  repeats: string
}

export type CalendarEventTileUIProps = {
  event: WorkspaceEvent
  /** Preformatted time range, e.g. "08:30 – 10:00". */
  timeText?: string
  /** Short block: title and time on one line. */
  compact?: boolean
  /** A banner in the all-day row. */
  allDay?: boolean
  isPast?: boolean
  /** Hoisted translations so 64–226 tiles never invoke `useTranslation` each. */
  labels?: CalendarEventTileLabels
}

/**
 * A course block of the timed grid and the all-day row: the OKLCH event
 * appearance (tinted surface, hue-matched ink, accent stripe) arrives through
 * CSS custom properties on a plain `<div>`, while static `.tc-event-tile` rules
 * live once on the parent container (`gridSx` / `eventTileHostSx`).
 */
export const CalendarEventTileUI = memo(function CalendarEventTileUI({
  event,
  timeText,
  compact = false,
  allDay = false,
  isPast = false,
  labels,
}: CalendarEventTileUIProps) {
  const flag =
    event.type === "exam"
      ? (labels?.exam ?? i18n.t("calendar:eventTypes.exam"))
      : event.canceled
        ? (labels?.canceled ?? i18n.t("calendar:event.canceled"))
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
    <div
      className="tc-event-tile"
      data-compact={compact}
      data-allday={allDay}
      data-past={isPast}
      data-canceled={event.canceled}
      data-repeats={event.repeat !== undefined}
      style={eventColorVars(event.color)}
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
              label={
                labels?.repeats ??
                i18n.t("calendar:personalEvents.repeat.repeats")
              }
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
    </div>
  )
})
