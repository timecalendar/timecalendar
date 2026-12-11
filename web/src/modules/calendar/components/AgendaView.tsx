import EventAvailableRounded from "@mui/icons-material/EventAvailableRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { addDays, isSameDay } from "date-fns"
import { useMemo } from "react"
import { EmptyState } from "@/design/components"
import {
  eventInterval,
  findWeekWithEvents,
  formatDayHeading,
  formatDayKey,
  overlaps,
  weekRange,
} from "../helpers/dateHelpers"
import type { WorkspaceEvent } from "../types"
import { AgendaEventCard } from "./AgendaEventCard"
import { WeekJumpButton } from "./WeekJumpButton"

export type AgendaViewProps = {
  events: readonly WorkspaceEvent[]
  anchorDate: Date
  now: Date
  onSelectEvent: (event: WorkspaceEvent) => void
  onJumpTo: (date: Date) => void
  showCalendar: boolean
}

type AgendaDay = {
  date: Date
  items: { event: WorkspaceEvent; start: Date; end: Date }[]
}

/** The week as a chronological list grouped by day. */
export function AgendaView({
  events,
  anchorDate,
  now,
  onSelectEvent,
  onJumpTo,
  showCalendar,
}: AgendaViewProps) {
  const days = useMemo<AgendaDay[]>(() => {
    const { start } = weekRange(anchorDate)
    return Array.from({ length: 7 }, (_, index) => {
      const date = addDays(start, index)
      const day = { start: date, end: addDays(date, 1) }
      const items = events
        .map((event) => ({ event, interval: eventInterval(event) }))
        .filter(({ interval }) => overlaps(interval, day))
        .map(({ event, interval }) => ({
          event,
          start: interval.start < day.start ? day.start : interval.start,
          end: interval.end > day.end ? day.end : interval.end,
        }))
        .sort(
          (a, b) =>
            Number(b.event.allDay) - Number(a.event.allDay) ||
            a.start.getTime() - b.start.getTime(),
        )
      return { date, items }
    }).filter((day) => day.items.length > 0)
  }, [events, anchorDate])

  if (days.length === 0) {
    const target = findWeekWithEvents(events, anchorDate)
    return (
      <EmptyState
        icon={<EventAvailableRounded />}
        title="Aucun cours cette semaine"
        description={
          target
            ? target < anchorDate
              ? "Profitez-en, ou allez directement à la dernière semaine de cours."
              : "Profitez-en, ou allez directement à la prochaine semaine de cours."
            : "Aucun cours dans vos calendriers visibles."
        }
        action={target && <WeekJumpButton target={target} onJump={onJumpTo} />}
      />
    )
  }

  return (
    <Box
      sx={{
        height: "100%",
        overflowY: "auto",
        px: { xs: 4, md: 8 },
        py: { xs: 4, md: 6 },
      }}
    >
      <Stack spacing={6} sx={{ maxWidth: 760, mx: "auto" }}>
        {days.map((day) => {
          const today = isSameDay(day.date, now)
          return (
            <Box
              component="section"
              key={formatDayKey(day.date)}
              aria-label={formatDayHeading(day.date, now)}
            >
              <Typography
                component="h2"
                variant="title"
                sx={{
                  mb: 2.5,
                  color: today ? "accent.fg" : "text.primary",
                  position: "sticky",
                  top: 0,
                  zIndex: 1,
                  py: 2,
                  bgcolor: "calendar.canvas",
                }}
              >
                {formatDayHeading(day.date, now)}
              </Typography>
              <Stack spacing={2}>
                {day.items.map(({ event, start, end }) => (
                  <AgendaEventCard
                    key={event.key}
                    event={event}
                    start={start}
                    end={end}
                    onSelect={onSelectEvent}
                    showCalendar={showCalendar}
                    ongoing={
                      !event.allDay &&
                      new Date(event.start) <= now &&
                      now < new Date(event.end)
                    }
                  />
                ))}
              </Stack>
            </Box>
          )
        })}
      </Stack>
    </Box>
  )
}
