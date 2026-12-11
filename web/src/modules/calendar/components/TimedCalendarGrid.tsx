import FullCalendar, {
  type CalendarRef,
  type DatesSetInfo,
  type DayHeaderInfo,
  type EventClickInfo,
  type EventDisplayInfo,
  type EventInput,
  type SlotHeaderInfo,
} from "@fullcalendar/react"
import frLocale from "@fullcalendar/react/locales/fr"
import classicTheme from "@fullcalendar/react/themes/classic"
import timeGridPlugin from "@fullcalendar/react/timegrid"
import Box from "@mui/material/Box"
import type { Theme } from "@mui/material/styles"
import { useCallback, useEffect, useMemo, useRef } from "react"
import {
  allDayDateKey,
  computeSlotWindow,
  computeWorkWeekHiddenDays,
  eventsInRange,
  viewRange,
} from "../helpers/dateHelpers"
import type { TimedViewMode, WorkspaceEvent } from "../types"
import { CalendarEventTile } from "./CalendarEventTile"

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

const PLUGINS = [classicTheme, timeGridPlugin]
const TIME_FORMAT = {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
} as const

const FULLCALENDAR_VIEW: Record<TimedViewMode, string> = {
  workWeek: "timeGridWeek",
  week: "timeGridWeek",
  day: "timeGridDay",
}

function toEventInput(event: WorkspaceEvent): EventInput {
  return event.allDay
    ? {
        id: event.key,
        title: event.title,
        start: allDayDateKey(event.start),
        end: allDayDateKey(event.end),
        allDay: true,
      }
    : {
        id: event.key,
        title: event.title,
        start: event.start,
        end: event.end,
        allDay: false,
      }
}

// Every slot gets a header so the axis can label whole hours whatever the
// half-hour the window starts on.
const renderSlotHeader = (info: SlotHeaderInfo) =>
  info.text.endsWith(":30") ? <span aria-hidden="true" /> : info.text

function DayHeader({ info }: { info: DayHeaderInfo }) {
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

// FullCalendar's classic theme reads `--fc-classic-*`: every one is bound to a
// `--tc-*` theme variable, so the grid follows the light / dark scheme with the
// rest of the page and no palette stylesheet is loaded.
const gridSx = (theme: Theme) => {
  const { palette } = theme.vars ?? theme
  return {
    height: "100%",
    minHeight: 0,
    backgroundColor: palette.calendar.canvas,
    "--fc-classic-button": palette.fg.default,
    "--fc-classic-button-border": palette.border.default,
    "--fc-classic-button-strong": palette.fg.default,
    "--fc-classic-button-strong-border": palette.border.strong,
    "--fc-classic-button-outline": palette.border.focus,
    "--fc-classic-button-foreground": palette.fg.inverse,
    "--fc-classic-primary": palette.accent.default,
    "--fc-classic-primary-foreground": palette.fg.onAccent,
    "--fc-classic-event": palette.accent.default,
    "--fc-classic-event-contrast": palette.fg.onAccent,
    "--fc-classic-background-event": palette.accent.subtle,
    "--fc-classic-highlight": palette.accent.subtle,
    "--fc-classic-today": "transparent",
    "--fc-classic-now": palette.calendar.nowLine,
    "--fc-classic-background": palette.calendar.canvas,
    "--fc-classic-faint": palette.calendar.chrome,
    "--fc-classic-muted": palette.bg.sunken,
    "--fc-classic-strong": palette.border.default,
    "--fc-classic-foreground": palette.fg.default,
    "--fc-classic-faint-foreground": palette.fg.subtle,
    "--fc-classic-muted-foreground": palette.fg.muted,
    "--fc-classic-border": palette.calendar.gridline,
    "--fc-classic-strong-border": palette.border.default,
    "--fc-classic-small-dot-width": "8px",
    "--fc-classic-large-dot-width": "10px",
    "--fc-classic-background-event-opacity": "15%",
    "--fc-classic-background-event-foreground-opacity": "50%",
    "--fc-classic-ring-color": palette.border.focus,
    "& .fc": {
      height: "100%",
      fontFamily: theme.typography.fontFamily,
      fontSize: "0.8125rem",
      color: palette.fg.default,
    },
    "& .tc-day-header": {
      display: "flex",
      alignItems: "baseline",
      justifyContent: "center",
      gap: "6px",
      paddingBlock: "6px",
      fontWeight: 600,
      color: palette.fg.muted,
      textTransform: "capitalize",
    },
    "& .tc-day-number": {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minWidth: 26,
      height: 26,
      paddingInline: "4px",
      borderRadius: 999,
      fontSize: "0.9375rem",
      fontWeight: 750,
      color: palette.fg.default,
    },
    "& .tc-day-header[data-today='true']": { color: palette.accent.fg },
    "& .tc-day-header[data-today='true'] .tc-day-number": {
      backgroundColor: palette.accent.default,
      color: palette.fg.onAccent,
    },
    // Our tile draws the event: the engine's own block stays transparent.
    "& .tc-fc-event": {
      backgroundColor: "transparent !important",
      borderColor: "transparent !important",
      boxShadow: "none !important",
      padding: "0 !important",
    },
    "& .tc-fc-event:focus-visible": {
      outline: `2px solid ${palette.border.focus}`,
      outlineOffset: 1,
      borderRadius: "6px",
    },
  }
}

/** The week / 5-day / day timed grid. */
export function TimedCalendarGrid({
  events,
  view,
  anchorDate,
  displayTimeZone,
  onSelectEvent,
  onDatesSet,
}: TimedCalendarGridProps) {
  const calendarRef = useRef<CalendarRef>(null)
  const fullCalendarView = FULLCALENDAR_VIEW[view]
  const anchorTime = anchorDate.getTime()

  const range = useMemo(
    () => viewRange(view, new Date(anchorTime)),
    [view, anchorTime],
  )
  const visibleEvents = useMemo(
    () => eventsInRange(events, range),
    [events, range],
  )
  const hiddenDays = useMemo(
    () =>
      view === "workWeek"
        ? computeWorkWeekHiddenDays(visibleEvents, new Date(anchorTime))
        : [],
    [view, visibleEvents, anchorTime],
  )
  const { slotMinTime, slotMaxTime } = useMemo(
    () => computeSlotWindow(visibleEvents, range),
    [visibleEvents, range],
  )

  const byKey = useMemo(
    () => new Map(events.map((event) => [event.key, event])),
    [events],
  )
  const eventInputs = useMemo(() => events.map(toEventInput), [events])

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
        <CalendarEventTile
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
    <Box sx={gridSx} data-testid="timed-calendar-grid">
      <FullCalendar
        ref={calendarRef}
        plugins={PLUGINS}
        locale={frLocale}
        timeZone={displayTimeZone}
        initialView={fullCalendarView}
        initialDate={new Date(anchorTime)}
        headerToolbar={false}
        firstDay={1}
        allDaySlot
        nowIndicator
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
        eventTimeFormat={TIME_FORMAT}
        dayHeaderFormat={{ weekday: "short", day: "numeric" }}
        dayHeaderContent={(info: DayHeaderInfo) => <DayHeader info={info} />}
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
}
