import Box from "@mui/material/Box"
import { addDays, addMonths, format, isSameMonth, startOfMonth } from "date-fns"
import { fr } from "date-fns/locale"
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

  // Stable cell metadata per month so week navigation within a month lets
  // unchanged MiniMonthDayUI cells bail out through React.memo.
  const rows = useMemo(() => {
    const monthDate = new Date(monthTime)
    const gridStart = startOfCalendarWeek(monthDate)
    return Array.from({ length: 6 }, (_, row) =>
      Array.from({ length: 7 }, (_, column) => {
        const date = addDays(gridStart, row * 7 + column)
        return {
          date,
          time: date.getTime(),
          column,
          inMonth: isSameMonth(date, monthDate),
          dayKey: formatDayKey(date),
          dayNumber: date.getDate(),
          ariaLabel: format(date, "EEEE d MMMM yyyy", { locale: fr }),
        }
      }),
    )
  }, [monthTime])

  const activeWeek = weekRange(anchorDate)
  const activeStart = activeWeek.start.getTime()
  const activeEnd = activeWeek.end.getTime()
  const todayKey = formatDayKey(now)
  const selectedKey = formatDayKey(anchorDate)

  const busyDays = useMemo(() => {
    const start = startOfCalendarWeek(new Date(monthTime))
    const shown = datesInRange(events, {
      start,
      end: addDays(start, DAYS_ON_SCREEN),
    })
    return busyDayKeys(shown, start, DAYS_ON_SCREEN)
  }, [events, monthTime])

  const title = useMemo(
    () => formatMonthTitle(new Date(monthTime)),
    [monthTime],
  )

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
        {rows.map((week, row) => (
          <Box key={row} sx={{ display: "contents" }}>
            {week.map((cell) => (
              <MiniMonthDayUI
                key={cell.column}
                date={cell.date}
                column={cell.column}
                inMonth={cell.inMonth}
                today={cell.dayKey === todayKey}
                selected={cell.dayKey === selectedKey}
                inActiveWeek={cell.time >= activeStart && cell.time < activeEnd}
                busy={busyDays.has(cell.dayKey)}
                ariaLabel={cell.ariaLabel}
                dayNumber={cell.dayNumber}
                onSelect={onSelectDate}
              />
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  )
})
