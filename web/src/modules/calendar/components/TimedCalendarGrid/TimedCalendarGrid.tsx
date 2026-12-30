import FullCalendar, {
  type CalendarRef,
  type DatesSetInfo,
  type DayHeaderInfo,
  type EventClickInfo,
  type EventDisplayInfo,
} from "@fullcalendar/react"
import frLocale from "@fullcalendar/react/locales/fr"
import Box from "@mui/material/Box"
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import type { TimedViewMode, WorkspaceEvent } from "../../types"
import { CalendarEventTileUI } from "../CalendarEventTileUI"
import { DayHeaderUI } from "./DayHeaderUI"
import {
  DAY_HEADER_FORMAT,
  EMPTY_TITLE_FORMAT,
  formatTime24,
  FULLCALENDAR_VIEW,
  PLUGINS,
  renderSlotHeader,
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

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect

const renderDayHeader = (info: DayHeaderInfo) => <DayHeaderUI info={info} />

const readWorkspaceEvent = (
  extendedProps: Record<string, unknown> | undefined,
): WorkspaceEvent | undefined =>
  extendedProps?.workspaceEvent as WorkspaceEvent | undefined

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
  const [initialDate] = useState(() => new Date(anchorTime))
  const { hiddenDays, slotMinTime, slotMaxTime, eventInputs } =
    useTimedGridLayout(events, view, anchorTime)

  const lastNavRef = useRef({ view: fullCalendarView, time: anchorTime })
  // The workspace drives navigation: follow its view and date before paint.
  useIsomorphicLayoutEffect(() => {
    const api = calendarRef.current?.getApi()
    if (!api) return
    if (
      lastNavRef.current.view === fullCalendarView &&
      lastNavRef.current.time === anchorTime
    )
      return
    lastNavRef.current = { view: fullCalendarView, time: anchorTime }
    if (api.view.type !== fullCalendarView)
      api.changeView(fullCalendarView, new Date(anchorTime))
    else api.gotoDate(new Date(anchorTime))
  }, [fullCalendarView, anchorTime])

  const onDatesSetRef = useRef(onDatesSet)
  const onSelectEventRef = useRef(onSelectEvent)
  useEffect(() => {
    onDatesSetRef.current = onDatesSet
    onSelectEventRef.current = onSelectEvent
  })

  const handleDatesSet = useCallback((info: DatesSetInfo) => {
    onDatesSetRef.current?.({ start: info.start, end: info.end })
  }, [])

  const handleEventClick = useCallback((info: EventClickInfo) => {
    info.jsEvent.preventDefault()
    const event = readWorkspaceEvent(info.event.extendedProps)
    if (event) onSelectEventRef.current(event)
  }, [])

  const tileLabels = useMemo(
    () => ({
      exam: t("eventTypes.exam"),
      canceled: t("event.canceled"),
      repeats: t("personalEvents.repeat.repeats"),
    }),
    [t],
  )

  const renderEvent = useCallback(
    (info: EventDisplayInfo) => {
      const event = readWorkspaceEvent(info.event.extendedProps)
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
          labels={tileLabels}
        />
      )
    },
    [tileLabels],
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
        slotHeaderFormat={formatTime24}
        slotHeaderInterval="00:30:00"
        slotHeaderContent={renderSlotHeader}
        allDayText="Journée"
        timedText={t("viewport.timed")}
        titleFormat={EMPTY_TITLE_FORMAT}
        eventTimeFormat={formatTime24}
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
