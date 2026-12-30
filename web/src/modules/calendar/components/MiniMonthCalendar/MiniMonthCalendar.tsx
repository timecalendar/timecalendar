import Box from "@mui/material/Box"
import {
  addDays,
  addMonths,
  isSameDay,
  isSameMonth,
  startOfMonth,
} from "date-fns"
import { memo, useMemo, useState } from "react"
import {
  busyDayKeys,
  formatDayKey,
  formatMonthTitle,
  startOfCalendarWeek,
  weekRange,
  weekdayShortLabels,
} from "../../business/dateHelpers"
import { datesInRange, type TimetableEvents } from "../../business/eventDates"
import { MiniMonthDayUI } from "./MiniMonthDayUI"
import { MiniMonthHeaderUI } from "./MiniMonthHeaderUI"

const DAYS_ON_SCREEN = 6 * 7

export type MiniMonthCalendarProps = {
  anchorDate: Date
  now: Date
  events: TimetableEvents
  onSelectDate: (date: Date) => void
}

/**
 * A Monday-first month grid: today ringed, the active week tinted, a dot under
 * days with courses. Remount it (key) to follow the anchor to another month.
 */
export const MiniMonthCalendar = memo(function MiniMonthCalendar({
  anchorDate,
  now,
  events,
  onSelectDate,
}: MiniMonthCalendarProps) {
  const [month, setMonth] = useState(() => startOfMonth(anchorDate))
  const monthTime = month.getTime()
  const gridStart = startOfCalendarWeek(month)
  const activeWeek = weekRange(anchorDate)
  const busyDays = useMemo(() => {
    const start = startOfCalendarWeek(new Date(monthTime))
    const shown = datesInRange(events, {
      start,
      end: addDays(start, DAYS_ON_SCREEN),
    })
    return busyDayKeys(shown, start, DAYS_ON_SCREEN)
  }, [events, monthTime])
  const title = formatMonthTitle(month)

  return (
    <Box>
      <MiniMonthHeaderUI
        title={title}
        onPrevious={() => setMonth((current) => addMonths(current, -1))}
        onNext={() => setMonth((current) => addMonths(current, 1))}
      />
      <Box
        role="group"
        aria-label={title}
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          rowGap: 0.5,
        }}
      >
        <Box sx={{ display: "contents" }}>
          {weekdayShortLabels(now).map((label) => (
            <Box
              key={label}
              aria-hidden
              sx={{
                textAlign: "center",
                fontSize: "0.6875rem",
                fontWeight: 650,
                color: "text.secondary",
                py: 1,
              }}
            >
              {label}
            </Box>
          ))}
        </Box>
        {Array.from({ length: 6 }, (_, row) => (
          <Box key={row} sx={{ display: "contents" }}>
            {Array.from({ length: 7 }, (_, column) => {
              const date = addDays(gridStart, row * 7 + column)
              return (
                <MiniMonthDayUI
                  key={column}
                  date={date}
                  column={column}
                  inMonth={isSameMonth(date, month)}
                  today={isSameDay(date, now)}
                  selected={isSameDay(date, anchorDate)}
                  inActiveWeek={
                    date >= activeWeek.start && date < activeWeek.end
                  }
                  busy={busyDays.has(formatDayKey(date))}
                  onSelect={onSelectDate}
                />
              )
            })}
          </Box>
        ))}
      </Box>
    </Box>
  )
})
