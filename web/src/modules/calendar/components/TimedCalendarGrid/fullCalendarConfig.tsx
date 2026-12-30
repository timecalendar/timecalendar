import type { EventInput, SlotHeaderInfo } from "@fullcalendar/react"
import classicTheme from "@fullcalendar/react/themes/classic"
import timeGridPlugin from "@fullcalendar/react/timegrid"
import { allDayDateKey } from "../../business/dateHelpers"
import type { TimedViewMode, WorkspaceEvent } from "../../types"

export const PLUGINS = [classicTheme, timeGridPlugin]

const pad2 = (value: number) => (value < 10 ? `0${value}` : `${value}`)

/**
 * Formats 24-hour clock times (`08:30`) and ranges (`08:30 – 10:00`) directly
 * from FullCalendar's already-expanded hours and minutes, avoiding the ~30
 * `Intl.DateTimeFormat` allocations and per-event `formatRangeToParts` calls
 * FullCalendar v7 triggers per week click with an object format.
 */
export const formatTime24 = (info: {
  start: { hour: number; minute: number }
  end?: { hour: number; minute: number } | null
}): string => {
  const start = `${pad2(info.start.hour)}:${pad2(info.start.minute)}`
  if (!info.end) return start
  return `${start} – ${pad2(info.end.hour)}:${pad2(info.end.minute)}`
}

/** The engine's toolbar is hidden (`headerToolbar={false}`): skip title formatting. */
export const EMPTY_TITLE_FORMAT = () => ""

export const DAY_HEADER_FORMAT = {
  weekday: "short",
  day: "numeric",
} as const

export const FULLCALENDAR_VIEW: Record<TimedViewMode, string> = {
  workWeek: "timeGridWeek",
  week: "timeGridWeek",
  day: "timeGridDay",
}

/** A workspace event as the engine takes it; all-day events by date. */
export function toEventInput(event: WorkspaceEvent): EventInput {
  return event.allDay
    ? {
        id: event.key,
        title: event.title,
        start: allDayDateKey(event.start),
        end: allDayDateKey(event.end),
        allDay: true,
        extendedProps: { workspaceEvent: event },
      }
    : {
        id: event.key,
        title: event.title,
        start: event.start,
        end: event.end,
        allDay: false,
        extendedProps: { workspaceEvent: event },
      }
}

// Every slot gets a header so the axis can label whole hours whatever the
// half-hour the window starts on.
export const renderSlotHeader = (info: SlotHeaderInfo) =>
  info.text.endsWith(":30") ? <span aria-hidden="true" /> : info.text
