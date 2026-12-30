import FullCalendar, {
  type CalendarRef,
  type DatesSetInfo,
  type DayHeaderInfo,
  type EventClickInfo,
  type EventDisplayInfo,
} from "@fullcalendar/react"
import frLocale from "@fullcalendar/react/locales/fr"
import Box from "@mui/material/Box"
import { memo, useCallback, useEffect, useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"
import type { TimedViewMode, WorkspaceEvent } from "../../types"
import { CalendarEventTileUI } from "../CalendarEventTileUI"
import { DayHeaderUI } from "./DayHeaderUI"
import {
  FULLCALENDAR_VIEW,
  PLUGINS,
  renderSlotHeader,
  TIME_FORMAT,
} from "./fullCalendarConfig"
import { gridSx } from "./gridSx"
import { useIsMeasured } from "./useIsMeasured"
import { useTimedGridLayout } from "./useTimedGridLayout"

// The one seam between the workspace and its timed-grid engine (FullCalendar
// Standard, MIT). The workspace owns the date, the view and the toolbar; the
// grid only draws `events` for `view` around `anchorDate` and reports clicks.

export type TimedCalendarGridProps = {
  events: readonly WorkspaceEvent[]
  view: TimedViewMode
  anchorDate: Date
  /** An IANA zone or "local". */
  displayTimeZone: string
  onSelectEvent: (event: WorkspaceEvent) => void
  onDatesSet?: (range: { start: Date; end: Date }) => void
}

const DAY_HEADER_FORMAT = { weekday: "short", day: "numeric" } as const

const renderDayHeader = (info: DayHeaderInfo) => <DayHeaderUI info={info} />

/** The week / 5-day / day timed grid. */
export const TimedCalendarGrid = memo(function TimedCalendarGrid({
  events,
  view,
  anchorDate,
  displayTimeZone,
  onSelectEvent,
  onDatesSet,
}: TimedCalendarGridProps) {
  const { t } = useTranslation("calendar")
  const gridRef = useRef<HTMLDivElement>(null)
  const isMeasured = useIsMeasured(gridRef)
  const calendarRef = useRef<CalendarRef>(null)
  const fullCalendarView = FULLCALENDAR_VIEW[view]
  const anchorTime = anchorDate.getTime()
  const initialDate = useMemo(() => new Date(anchorTime), [anchorTime])
  const { hiddenDays, slotMinTime, slotMaxTime, byKey, eventInputs } =
    useTimedGridLayout(events, view, anchorTime)

  // The workspace drives navigation: follow its view and date.
  useEffect(() => {
    const api = calendarRef.current?.getApi()
    if (!api) return
    if (api.view.type !== fullCalendarView)
      api.changeView(fullCalendarView, new Date(anchorTime))
    else api.gotoDate(new Date(anchorTime))
  }, [fullCalendarView, anchorTime])

  const onDatesSetRef = useRef(onDatesSet)
  useEffect(() => {
    onDatesSetRef.current = onDatesSet
  })
  const handleDatesSet = useCallback((info: DatesSetInfo) => {
    onDatesSetRef.current?.({ start: info.start, end: info.end })
  }, [])

  const handleEventClick = useCallback(
    (info: EventClickInfo) => {
      info.jsEvent.preventDefault()
      const event = byKey.get(info.event.id)
      if (event) onSelectEvent(event)
    },
    [byKey, onSelectEvent],
  )

  const renderEvent = useCallback(
    (info: EventDisplayInfo) => {
      const event = byKey.get(info.event.id)
      if (!event) return null
      const minutes =
        info.event.start && info.event.end
          ? (info.event.end.getTime() - info.event.start.getTime()) / 60_000
          : 60
      return (
        <CalendarEventTileUI
          event={event}
          timeText={info.timeText}
          allDay={info.event.allDay}
          compact={!info.event.allDay && (info.isShort || minutes <= 50)}
          isPast={info.isPast}
        />
      )
    },
    [byKey],
  )

  return (
    <Box
      ref={gridRef}
      sx={gridSx}
      style={{ visibility: isMeasured ? undefined : "hidden" }}
      data-testid="timed-calendar-grid"
    >
      <FullCalendar
        ref={calendarRef}
        plugins={PLUGINS}
        locale={frLocale}
        timeZone={displayTimeZone}
        initialView={fullCalendarView}
        initialDate={initialDate}
        headerToolbar={false}
        firstDay={1}
        allDaySlot
        nowIndicator
        nowIndicatorLineClass="tc-now-line"
        slotEventOverlap={false}
        hiddenDays={hiddenDays}
        slotMinTime={slotMinTime}
        slotMaxTime={slotMaxTime}
        scrollTime="08:00:00"
        scrollTimeReset={false}
        slotHeaderFormat={TIME_FORMAT}
        slotHeaderInterval="00:30:00"
        slotHeaderContent={renderSlotHeader}
        allDayText="Journée"
        timedText={t("viewport.timed")}
        eventTimeFormat={TIME_FORMAT}
        dayHeaderFormat={DAY_HEADER_FORMAT}
        dayHeaderContent={renderDayHeader}
        height="100%"
        expandRows
        eventMinHeight={20}
        eventShortHeight={40}
        events={eventInputs}
        eventClass="tc-fc-event"
        eventContent={renderEvent}
        eventClick={handleEventClick}
        datesSet={handleDatesSet}
      />
    </Box>
  )
})
