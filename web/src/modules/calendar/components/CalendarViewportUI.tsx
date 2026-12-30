import EventAvailableRounded from "@mui/icons-material/EventAvailableRounded"
import Box from "@mui/material/Box"
import CircularProgress from "@mui/material/CircularProgress"
import Typography from "@mui/material/Typography"
import { memo, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import { eventsInRange, viewRange } from "../business/dateHelpers"
import { findOtherWeek, type TimetableEvents } from "../business/eventDates"
import type { CalendarViewMode, WorkspaceEvent } from "../types"
import { AgendaViewUI } from "./AgendaViewUI"
import { LiveAgendaView } from "./LiveAgendaView"
import { LiveMobileDayView } from "./MobileDayView/LiveMobileDayView"
import { MobileDayView } from "./MobileDayView/MobileDayView"
import { DownloadedGrid, GRID_KEY } from "./TimedCalendarGrid/DownloadedGrid"
import { WeekJumpButtonUI } from "./WeekJumpButtonUI"

export type CalendarViewportUIProps = {
  /** What the week of `anchorDate` shows. */
  weekEvents: readonly WorkspaceEvent[]
  /** To leave a day or a week without events. */
  events: TimetableEvents
  /** The view actually drawn (phones draw the day view for every timed view). */
  view: CalendarViewMode
  anchorDate: Date
  /** Optional explicit clock; when omitted, only views that need it subscribe to `useNow()`. */
  now?: Date
  mobile: boolean
  showCalendar: boolean
  onSelectEvent: (event: WorkspaceEvent) => void
  onJumpTo: (date: Date) => void
}

/**
 * The calendar body of the workspace: the agenda, the phone day timeline or
 * the desktop timed grid, with a way out of an empty week.
 */
export const CalendarViewportUI = memo(function CalendarViewportUI({
  weekEvents,
  events,
  view,
  anchorDate,
  now,
  mobile,
  showCalendar,
  onSelectEvent,
  onJumpTo,
}: CalendarViewportUIProps) {
  const { t } = useTranslation("calendar")
  const rangeEmpty = useMemo(
    () => eventsInRange(weekEvents, viewRange(view, anchorDate)).length === 0,
    [weekEvents, view, anchorDate],
  )
  const jumpTarget = useMemo(
    () => (rangeEmpty ? findOtherWeek(events, anchorDate) : null),
    [rangeEmpty, events, anchorDate],
  )

  if (view === "agenda")
    return now ? (
      <AgendaViewUI
        events={weekEvents}
        jumpTarget={jumpTarget}
        anchorDate={anchorDate}
        now={now}
        onSelectEvent={onSelectEvent}
        onJumpTo={onJumpTo}
        showCalendar={showCalendar}
      />
    ) : (
      <LiveAgendaView
        events={weekEvents}
        jumpTarget={jumpTarget}
        anchorDate={anchorDate}
        onSelectEvent={onSelectEvent}
        onJumpTo={onJumpTo}
        showCalendar={showCalendar}
      />
    )

  if (mobile)
    return now ? (
      <MobileDayView
        events={weekEvents}
        jumpTarget={jumpTarget}
        anchorDate={anchorDate}
        now={now}
        onSelectDate={onJumpTo}
        onSelectEvent={onSelectEvent}
        showCalendar={showCalendar}
      />
    ) : (
      <LiveMobileDayView
        events={weekEvents}
        jumpTarget={jumpTarget}
        anchorDate={anchorDate}
        onSelectDate={onJumpTo}
        onSelectEvent={onSelectEvent}
        showCalendar={showCalendar}
      />
    )

  return (
    <Box sx={{ position: "relative", height: "100%" }}>
      <SuspenseErrorBoundary
        retryQueryKey={GRID_KEY}
        fallback={
          <Box sx={{ display: "grid", placeItems: "center", height: "100%" }}>
            <CircularProgress size={28} aria-label={t("viewport.loading")} />
          </Box>
        }
      >
        <DownloadedGrid
          events={weekEvents}
          view={view}
          anchorDate={anchorDate}
          displayTimeZone="local"
          onSelectEvent={onSelectEvent}
        />
      </SuspenseErrorBoundary>
      {rangeEmpty && (
        <Box
          role="status"
          sx={(t) => {
            const { palette } = t.vars ?? t
            return {
              position: "absolute",
              left: "50%",
              bottom: 24,
              transform: "translateX(-50%)",
              zIndex: 5,
              display: "flex",
              alignItems: "center",
              gap: 3,
              px: 4,
              py: 2.5,
              borderRadius: `${t.design.radius.lg}px`,
              border: `1px solid ${palette.border.default}`,
              bgcolor: palette.bg.raised,
              boxShadow: palette.elevation.md,
              whiteSpace: "nowrap",
            }
          }}
        >
          <EventAvailableRounded sx={{ color: "text.secondary" }} aria-hidden />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {view === "day" ? t("viewport.emptyDay") : t("viewport.emptyWeek")}
          </Typography>
          {jumpTarget && (
            <WeekJumpButtonUI
              target={jumpTarget}
              anchorDate={anchorDate}
              onJump={onJumpTo}
            />
          )}
        </Box>
      )}
    </Box>
  )
})
