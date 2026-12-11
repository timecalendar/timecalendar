import EventAvailableRounded from "@mui/icons-material/EventAvailableRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { isSameDay } from "date-fns"
import { useMemo } from "react"
import { EmptyState } from "@/design/components"
import {
  eventsByDay,
  findWeekWithEvents,
  formatDayHeading,
  formatDayKey,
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

/** The week as a chronological list grouped by day. */
export function AgendaView({
  events,
  anchorDate,
  now,
  onSelectEvent,
  onJumpTo,
  showCalendar,
}: AgendaViewProps) {
  const days = useMemo(
    () =>
      eventsByDay(events, weekRange(anchorDate)).filter(
        (day) => day.items.length > 0,
      ),
    [events, anchorDate],
  )

  if (days.length === 0) {
    const target = findWeekWithEvents(events, anchorDate)
    return (
      <EmptyState
        icon={<EventAvailableRounded />}
        title="Aucun cours cette semaine"
        description={
          target
            ? target < anchorDate
              ? "Aucune séance après cette date."
              : "Rien de prévu d’ici la prochaine semaine de cours."
            : "Aucun cours dans vos calendriers visibles."
        }
        action={
          target && (
            <WeekJumpButton
              target={target}
              anchorDate={anchorDate}
              onJump={onJumpTo}
            />
          )
        }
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
