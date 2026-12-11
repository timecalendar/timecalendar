import Box from "@mui/material/Box"
import type { DayHeaderInfo } from "@fullcalendar/react"

/** A day column's header: weekday and day number, highlighted today. */
export function DayHeaderUI({ info }: { info: DayHeaderInfo }) {
  return (
    <Box
      className="tc-day-header"
      data-today={info.isToday}
      aria-label={info.text}
    >
      <span className="tc-day-weekday">{info.weekdayText || info.text}</span>
      {info.dayNumberText && (
        <span className="tc-day-number">{info.dayNumberText}</span>
      )}
    </Box>
  )
}
