import EventAvailableRounded from "@mui/icons-material/EventAvailableRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { isSameDay } from "date-fns"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { EmptyState } from "@timecalendar/design/components"
import {
  eventsByDay,
  formatDayHeading,
  formatDayKey,
  weekRange,
} from "../business/dateHelpers"
import type { WorkspaceEvent } from "../types"
import { AgendaEventCardUI } from "./AgendaEventCardUI"
import { WeekJumpButtonUI } from "./WeekJumpButtonUI"

export type AgendaViewUIProps = {
  /** What the week of `anchorDate` shows. */
  events: readonly WorkspaceEvent[]
  /** Another week that has events, when this one has none. */
  jumpTarget: Date | null
  anchorDate: Date
  now: Date
  onSelectEvent: (event: WorkspaceEvent) => void
  onJumpTo: (date: Date) => void
  showCalendar: boolean
}

/** The week as a chronological list grouped by day. */
export function AgendaViewUI({
  events,
  jumpTarget,
  anchorDate,
  now,
  onSelectEvent,
  onJumpTo,
  showCalendar,
}: AgendaViewUIProps) {
  const { t } = useTranslation("calendar")
  const days = useMemo(
    () =>
      eventsByDay(events, weekRange(anchorDate)).filter(
        (day) => day.items.length > 0,
      ),
    [events, anchorDate],
  )

  if (days.length === 0) {
    return (
      <EmptyState
        icon={<EventAvailableRounded />}
        title={t("agenda.emptyTitle")}
        description={
          jumpTarget
            ? jumpTarget < anchorDate
              ? t("agenda.noSessionAfter")
              : t("agenda.nothingUntilNext")
            : t("agenda.noCourses")
        }
        action={
          jumpTarget && (
            <WeekJumpButtonUI
              target={jumpTarget}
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
        pt: { xs: 4, md: 6 },
        // Phones: room for the "New event" button over the last row.
        pb: { xs: 22, md: 6 },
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
                  <AgendaEventCardUI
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
