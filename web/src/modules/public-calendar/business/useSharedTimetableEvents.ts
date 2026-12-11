import { startOfDay } from "date-fns"
import { useMemo } from "react"
import {
  findWeekWithEvents,
  startOfCalendarWeek,
} from "@/modules/calendar/business/dateHelpers"
import { mergeVisibleEvents } from "@/modules/calendar/business/workspaceEvents"
import { CALENDAR_COLORS } from "@/modules/calendar/store/workspaceReducers"
import type { SyncedCalendar } from "@/modules/calendar/types"

/** The shared calendar's events, in the workspace's event shape. */
export function useSharedTimetableEvents({ calendar, events }: SyncedCalendar) {
  return useMemo(
    () =>
      mergeVisibleEvents(
        [
          {
            id: "shared",
            token: calendar.token,
            name: calendar.name,
            color: CALENDAR_COLORS[0],
            visible: true,
          },
        ],
        () => events,
      ),
    [calendar.token, calendar.name, events],
  )
}

/** This week, or the nearest week with courses. */
export const initialSharedAnchor = (synced: SyncedCalendar) => () => {
  const today = startOfDay(new Date())
  const target = findWeekWithEvents(synced.events, today)
  return target && target.getTime() !== startOfCalendarWeek(today).getTime()
    ? target
    : today
}
