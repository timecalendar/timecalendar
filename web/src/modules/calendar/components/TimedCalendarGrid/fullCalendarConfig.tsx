import type { EventInput, SlotHeaderInfo } from "@fullcalendar/react"
import classicTheme from "@fullcalendar/react/themes/classic"
import timeGridPlugin from "@fullcalendar/react/timegrid"
import { allDayDateKey } from "../../business/dateHelpers"
import type { TimedViewMode, WorkspaceEvent } from "../../types"

export const PLUGINS = [classicTheme, timeGridPlugin]

export const TIME_FORMAT = {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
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
      }
    : {
        id: event.key,
        title: event.title,
        start: event.start,
        end: event.end,
        allDay: false,
      }
}

// Every slot gets a header so the axis can label whole hours whatever the
// half-hour the window starts on.
export const renderSlotHeader = (info: SlotHeaderInfo) =>
  info.text.endsWith(":30") ? <span aria-hidden="true" /> : info.text
