import Box from "@mui/material/Box"
import { addDays, isSameDay } from "date-fns"
import { useMemo } from "react"
import {
  busyDayKeys,
  findWeekWithEvents,
  startOfCalendarWeek,
} from "../../business/dateHelpers"
import type { WorkspaceEvent } from "../../types"
import { DayAgendaUI } from "./DayAgendaUI"
import { collectDayItems, nowMarkerIndex } from "./dayItems"
import { useDaySwipe } from "./useDaySwipe"
import { WeekStripUI } from "./WeekStripUI"

export type MobileDayViewProps = {
  events: readonly WorkspaceEvent[]
  anchorDate: Date
  now: Date
  onSelectDate: (date: Date) => void
  onSelectEvent: (event: WorkspaceEvent) => void
  showCalendar: boolean
}

/** The phone layout: a Monday–Sunday strip over the selected day's timeline. */
export function MobileDayView({
  events,
  anchorDate,
  now,
  onSelectDate,
  onSelectEvent,
  showCalendar,
}: MobileDayViewProps) {
  const weekStartTime = startOfCalendarWeek(anchorDate).getTime()
  const busyDays = useMemo(
    () => busyDayKeys(events, new Date(weekStartTime), 7),
    [events, weekStartTime],
  )
  const dayStartTime = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate(),
  ).getTime()
  const items = useMemo(
    () => collectDayItems(events, dayStartTime),
    [events, dayStartTime],
  )
  const swipe = useDaySwipe((direction) =>
    onSelectDate(addDays(anchorDate, direction)),
  )

  const weekStart = new Date(weekStartTime)
  const target =
    items.length === 0 ? findWeekWithEvents(events, anchorDate) : null
  const jumpTarget = target && !isSameDay(target, weekStart) ? target : null

  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
      }}
    >
      <WeekStripUI
        weekStart={weekStart}
        selectedDate={anchorDate}
        now={now}
        busyDays={busyDays}
        onSelectDate={onSelectDate}
      />
      <Box
        onTouchStart={swipe.onTouchStart}
        onTouchEnd={swipe.onTouchEnd}
        sx={{
          flex: 1,
          overflowY: "auto",
          px: 4,
          pt: 4,
          pb: 22,
          touchAction: "pan-y",
        }}
      >
        <DayAgendaUI
          date={anchorDate}
          now={now}
          items={items}
          nowIndex={nowMarkerIndex(items, now, isSameDay(anchorDate, now))}
          jumpTarget={jumpTarget}
          showCalendar={showCalendar}
          onSelectEvent={onSelectEvent}
          onJump={onSelectDate}
        />
      </Box>
    </Box>
  )
}
