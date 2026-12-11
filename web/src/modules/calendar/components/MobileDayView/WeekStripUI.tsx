import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import { addDays, isSameDay } from "date-fns"
import { formatDayKey } from "../../business/dateHelpers"
import { WeekStripDayUI } from "./WeekStripDayUI"

export type WeekStripUIProps = {
  weekStart: Date
  selectedDate: Date
  now: Date
  /** `formatDayKey` of the days with courses. */
  busyDays: ReadonlySet<string>
  onSelectDate: (date: Date) => void
}

/** The phone's Monday–Sunday strip, with previous/next week buttons. */
export function WeekStripUI({
  weekStart,
  selectedDate,
  now,
  busyDays,
  onSelectDate,
}: WeekStripUIProps) {
  return (
    <Stack
      direction="row"
      sx={{
        alignItems: "center",
        px: 1,
        py: 2,
        borderBottom: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <IconButton
        aria-label="Semaine précédente"
        onClick={() => onSelectDate(addDays(selectedDate, -7))}
        size="small"
      >
        <ChevronLeftRounded />
      </IconButton>
      <Box
        role="group"
        aria-label="Jours de la semaine"
        sx={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          gap: 0.5,
        }}
      >
        {Array.from({ length: 7 }, (_, index) => {
          const date = addDays(weekStart, index)
          return (
            <WeekStripDayUI
              key={index}
              date={date}
              selected={isSameDay(date, selectedDate)}
              today={isSameDay(date, now)}
              busy={busyDays.has(formatDayKey(date))}
              onSelect={onSelectDate}
            />
          )
        })}
      </Box>
      <IconButton
        aria-label="Semaine suivante"
        onClick={() => onSelectDate(addDays(selectedDate, 7))}
        size="small"
      >
        <ChevronRightRounded />
      </IconButton>
    </Stack>
  )
}
