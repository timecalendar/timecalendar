import { router, useLocalSearchParams } from "expo-router"
import { useEffect, useReducer, useRef, useState } from "react"
import { useWindowDimensions } from "react-native"

import {
  type CalendarTimelineMode,
  dayKey,
  dayKeyToDate,
  minuteOfDayInZone,
  normalizeTimelineAnchor,
  nowAnchoredRawOffset,
  useCalendarClock,
} from "@/features/calendar/data"
import {
  type CalendarView,
  useCalendarViewPreference,
  useCalendarZoomPreference,
  useDisplayZone,
} from "@/features/settings/prefs"

export type { CalendarView } from "@/features/settings/prefs"

const LAUNCH_FIRST_WEEKDAY = 1 as const
/** How far (pt) the timeline may drift from the now-anchored offset before Today returns. */
export const TIMELINE_AWAY_FROM_NOW = 240
// The controller never measures the canvas; the now anchor is estimated from
// the window, which only needs to be close enough to tell "near now" from "away".
const ESTIMATED_VIEWPORT_FRACTION = 0.6

type CalendarControllerState = {
  view: CalendarView
  mode: CalendarTimelineMode
  /**
   * The focused civil day (`YYYY-MM-DD`), zone-independent: Week shows the
   * week holding it, Day and Agenda open on it, and a display-zone change
   * re-resolves it instead of shifting the instant. `null` follows today,
   * so a midnight rollover moves the focus with the clock.
   */
  focusedDayKey: string | null
}

type CalendarControllerAction =
  /** A page the timeline settled on (a swipe, an accessible page step). */
  | { type: "commit"; date: Date }
  /** An exact civil day to show (Today, a deep link). */
  | { type: "focus"; key: string }
  | { type: "view"; view: CalendarView }

// A `focusDate` param is a zone calendar day (`YYYY-MM-DD`); reject malformed
// or non-existent dates (2026-02-31 yields an Invalid Date from the day-key seam).
function parseFocusDate(value: string, zone: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
  const target = dayKeyToDate(value, zone)
  return Number.isNaN(target.getTime()) ? undefined : value
}

function anchorKey(
  key: string,
  mode: CalendarTimelineMode,
  zone: string,
): string {
  return dayKey(
    normalizeTimelineAnchor(
      dayKeyToDate(key, zone),
      mode,
      zone,
      LAUNCH_FIRST_WEEKDAY,
    ),
    zone,
  )
}

export function useCalendarScreenController() {
  const { focusDate } = useLocalSearchParams<{ focusDate?: string }>()
  const displayZone = useDisplayZone()
  const { height: windowHeight } = useWindowDimensions()
  const { view: persistedView, setView: persistView } =
    useCalendarViewPreference()
  const { pixelsPerHour, setPixelsPerHour } = useCalendarZoomPreference()
  // The one clock on this route: the Today cue, the Today action, and the
  // timeline's current-time indicator all read it, so they agree instant by
  // instant and roll over midnight together.
  const now = useCalendarClock()
  const todayKey = dayKey(now, displayZone)
  // The latest settled vertical offset. A ref: a scroll stop must not
  // re-render the screen, and on iOS a changed `contentOffset` prop would
  // re-seek the canvas. The timeline reads it only when it mounts (leaving
  // Agenda) or with a zoom settlement, through the snapshot below.
  const verticalOffsetRef = useRef<number | null>(null)
  const [verticalOffset, setVerticalOffsetSnapshot] = useState(0)
  // Flips (and re-renders) only when the timeline crosses the away threshold.
  const [timelineAwayFromNow, setTimelineAwayFromNow] = useState(false)
  const [agendaAwayFromToday, setAgendaAwayFromToday] = useState(false)
  const [hasSettledVerticalOffset, setHasSettledVerticalOffset] =
    useState(false)
  const [state, dispatch] = useReducer(
    (
      state: CalendarControllerState,
      action: CalendarControllerAction,
    ): CalendarControllerState => {
      if (action.type === "view") {
        const mode = action.view === "agenda" ? state.mode : action.view
        return action.view === state.view && mode === state.mode
          ? state
          : { ...state, view: action.view, mode }
      }
      if (action.type === "focus") {
        const focusedDayKey = action.key === todayKey ? null : action.key
        return focusedDayKey === state.focusedDayKey
          ? state
          : { ...state, focusedDayKey }
      }
      // A commit names the page, not a day: the page the focused day already
      // sits on keeps it (Day Thu → Week → Day stays on Thursday), and a Week
      // page holding today focuses today, as the Agenda does.
      const committed = dayKey(action.date, displayZone)
      const page = anchorKey(committed, state.mode, displayZone)
      const current = state.focusedDayKey ?? todayKey
      if (page === anchorKey(current, state.mode, displayZone)) return state
      const focusedDayKey =
        committed === todayKey ||
        (state.mode === "week" &&
          page === anchorKey(todayKey, "week", displayZone))
          ? null
          : committed
      return { ...state, focusedDayKey }
    },
    undefined,
    (): CalendarControllerState => ({
      view: persistedView,
      mode: persistedView === "day" ? "day" : "week",
      focusedDayKey: null,
    }),
  )
  const { view, mode } = state
  const focusedDayKey = state.focusedDayKey ?? todayKey
  const selectedDate = normalizeTimelineAnchor(
    dayKeyToDate(focusedDayKey, displayZone),
    mode,
    displayZone,
    LAUNCH_FIRST_WEEKDAY,
  )
  // The Agenda opens on the exact focused day; on today it opens on `now`.
  const agendaFocusDay =
    focusedDayKey === todayKey ? now : dayKeyToDate(focusedDayKey, displayZone)

  const pageHoldsToday =
    view === "agenda"
      ? focusedDayKey === todayKey
      : anchorKey(focusedDayKey, mode, displayZone) ===
        anchorKey(todayKey, mode, displayZone)
  const canGoToToday =
    !pageHoldsToday ||
    (view === "agenda" ? agendaAwayFromToday : timelineAwayFromNow)

  const goToToday = () => {
    dispatch({ type: "focus", key: todayKey })
    setTimelineAwayFromNow(false)
    setAgendaAwayFromToday(false)
  }
  const commitDate = (date: Date) => {
    dispatch({ type: "commit", date })
  }

  useEffect(() => {
    if (focusDate === undefined) return
    const target = parseFocusDate(focusDate, displayZone)
    if (target !== undefined) dispatch({ type: "focus", key: target })
    router.setParams({ focusDate: undefined })
  }, [focusDate, displayZone])

  const setView = (nextView: CalendarView) => {
    persistView(nextView)
    if (verticalOffsetRef.current !== null)
      setVerticalOffsetSnapshot(verticalOffsetRef.current)
    setAgendaAwayFromToday(false)
    dispatch({ type: "view", view: nextView })
  }
  const settleVerticalOffset = (offset: number) => {
    verticalOffsetRef.current = Number.isFinite(offset) ? offset : 0
    setHasSettledVerticalOffset(true)
    const nowOffset = nowAnchoredRawOffset({
      minuteOfDay: minuteOfDayInZone(now, displayZone),
      pixelsPerHour,
      geometry: {
        viewportHeight: windowHeight * ESTIMATED_VIEWPORT_FRACTION,
        topInset: 0,
        bottomInset: 0,
      },
    })
    setTimelineAwayFromNow(
      Math.abs(verticalOffsetRef.current - nowOffset) > TIMELINE_AWAY_FROM_NOW,
    )
  }
  // A zoom re-renders anyway: its offset travels with its scale, so the
  // timeline can tell an acknowledgement from an outside zoom change.
  const settleZoom = (settlement: {
    pixelsPerHour: number
    rawOffset: number
  }) => {
    verticalOffsetRef.current = Number.isFinite(settlement.rawOffset)
      ? settlement.rawOffset
      : 0
    setHasSettledVerticalOffset(true)
    setPixelsPerHour(settlement.pixelsPerHour)
    setVerticalOffsetSnapshot(verticalOffsetRef.current)
  }

  return {
    view,
    setView,
    now,
    todayKey,
    timelineMode: mode,
    selectedDate,
    focusedDayKey,
    agendaFocusDay,
    firstWeekday: LAUNCH_FIRST_WEEKDAY,
    displayZone,
    canGoToToday,
    goToToday,
    commitDate,
    verticalOffset,
    /** Whether the timeline has reported a settled vertical offset yet. */
    hasSettledVerticalOffset,
    pixelsPerHour,
    settleVerticalOffset,
    settleZoom,
    setAgendaAwayFromToday,
  }
}
