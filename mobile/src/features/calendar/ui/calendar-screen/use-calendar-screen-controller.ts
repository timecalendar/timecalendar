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
import { useWorkspaceLayout, useWorkspaceState } from "@/workspace"

export type { CalendarView } from "@/features/settings/prefs"

const LAUNCH_FIRST_WEEKDAY = 1 as const
/** How far (pt) the timeline may drift from the now-anchored offset before Today returns. */
export const TIMELINE_AWAY_FROM_NOW = 240
// The controller never measures the canvas; the now anchor is estimated from
// the window, which only needs to be close enough to tell "near now" from "away".
const ESTIMATED_VIEWPORT_FRACTION = 0.6
/**
 * How long after Today the next settled offset is trusted as "at now": the
 * timeline's own now-scroll lands there (synchronously, on the measured
 * canvas), so the window estimate must not override it.
 */
const TODAY_SETTLE_WINDOW_MS = 1500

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
  /**
   * Counts handled `focusDate` links, even one naming the day already
   * focused, so the screen can scroll a kept Agenda back to it.
   */
  focusRequests: number
}

type CalendarControllerAction =
  /** A page the timeline settled on (a swipe, an accessible page step). */
  | { type: "commit"; date: Date }
  /** An exact civil day to show (Today, a deep link). */
  | { type: "focus"; key: string; request?: boolean }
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

export function useCalendarScreenController({
  forceCompactDay = false,
}: {
  forceCompactDay?: boolean
} = {}) {
  const { focusDate } = useLocalSearchParams<{ focusDate?: string }>()
  const {
    focusedDayKey: workspaceFocusedDayKey,
    focusVersion: workspaceFocusVersion,
  } = useWorkspaceState()
  const handledWorkspaceFocusRef = useRef(0)
  const displayZone = useDisplayZone()
  const { height: windowHeight } = useWindowDimensions()
  const prefBucket = useWorkspaceLayout().usesSplitView ? "regular" : "compact"
  const { view: persistedView, setView: persistView } =
    useCalendarViewPreference(prefBucket)
  const { pixelsPerHour, setPixelsPerHour } =
    useCalendarZoomPreference(prefBucket)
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
  const [timelineAwayFromNow, setTimelineAwayFromNowState] = useState(false)
  // Set once the timeline reports its measured answer: from then on the
  // window estimate below never overrides it.
  const measuredAwayRef = useRef(false)
  const [hasMeasuredAway, setHasMeasuredAway] = useState(false)
  const setTimelineAwayFromNow = (away: boolean) => {
    measuredAwayRef.current = true
    setHasMeasuredAway(true)
    setTimelineAwayFromNowState(away)
  }
  const [agendaAwayFromToday, setAgendaAwayFromToday] = useState(false)
  const [hasSettledVerticalOffset, setHasSettledVerticalOffset] =
    useState(false)
  // Until when a settled offset is the landing of Today's now-scroll.
  const todayScrollUntilRef = useRef(0)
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
        if (action.request === true)
          return {
            ...state,
            focusedDayKey,
            focusRequests: state.focusRequests + 1,
          }
        return focusedDayKey === state.focusedDayKey
          ? state
          : { ...state, focusedDayKey }
      }
      // A commit names the page, not a day: the page the focused day already
      // sits on keeps it (Day Thu → Week → Day stays on Thursday), and a Week
      // page holding today focuses today, as the Agenda does.
      const commitMode: CalendarTimelineMode =
        forceCompactDay && state.mode === "week" ? "day" : state.mode
      const committed = dayKey(action.date, displayZone)
      const page = anchorKey(committed, commitMode, displayZone)
      const current = state.focusedDayKey ?? todayKey
      if (page === anchorKey(current, commitMode, displayZone)) return state
      const focusedDayKey =
        committed === todayKey ||
        (commitMode === "week" &&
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
      focusRequests: 0,
    }),
  )
  const prevBucketRef = useRef(prefBucket)
  useEffect(() => {
    if (prevBucketRef.current === prefBucket) return
    prevBucketRef.current = prefBucket
    dispatch({ type: "view", view: persistedView })
  }, [prefBucket, persistedView])

  const view: CalendarView =
    forceCompactDay && state.view === "week" ? "day" : state.view
  const mode: CalendarTimelineMode =
    forceCompactDay && state.mode === "week" ? "day" : state.mode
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
    todayScrollUntilRef.current = Date.now() + TODAY_SETTLE_WINDOW_MS
    setTimelineAwayFromNowState(false)
    setAgendaAwayFromToday(false)
  }
  const commitDate = (date: Date) => {
    dispatch({ type: "commit", date })
  }

  useEffect(() => {
    if (focusDate === undefined) return
    const target = parseFocusDate(focusDate, displayZone)
    if (target !== undefined)
      dispatch({ type: "focus", key: target, request: true })
    router.setParams({ focusDate: undefined })
  }, [focusDate, displayZone])

  useEffect(() => {
    if (
      workspaceFocusVersion === 0 ||
      workspaceFocusVersion === handledWorkspaceFocusRef.current ||
      workspaceFocusedDayKey === null
    ) {
      return
    }
    handledWorkspaceFocusRef.current = workspaceFocusVersion
    const target = parseFocusDate(workspaceFocusedDayKey, displayZone)
    if (target !== undefined) {
      dispatch({ type: "focus", key: target, request: true })
    }
  }, [workspaceFocusVersion, workspaceFocusedDayKey, displayZone])

  const setView = (nextView: CalendarView) => {
    persistView(nextView)
    if (verticalOffsetRef.current !== null)
      setVerticalOffsetSnapshot(verticalOffsetRef.current)
    setAgendaAwayFromToday(false)
    dispatch({ type: "view", view: nextView })
  }
  // The fallback when the timeline does not report a measured answer. Where
  // now sits in the viewport (pt below its top) is calibrated from the landing
  // of Today's own now-scroll, which used the measured canvas; until then it is
  // estimated from the window, good enough to tell "near now" from "away".
  // The anchor is scale-independent, so a zoom re-judges the offset against it.
  const nowViewportAnchorRef = useRef<number | null>(null)
  const nowOffsetAt = (scale: number) => {
    const minuteOfDay = minuteOfDayInZone(now, displayZone)
    const anchor = nowViewportAnchorRef.current
    if (anchor !== null) return (minuteOfDay * scale) / 60 - anchor
    return nowAnchoredRawOffset({
      minuteOfDay,
      pixelsPerHour: scale,
      geometry: {
        viewportHeight: windowHeight * ESTIMATED_VIEWPORT_FRACTION,
        topInset: 0,
        bottomInset: 0,
      },
    })
  }
  const estimateAwayFromNow = (offset: number, scale: number) =>
    Math.abs(offset - nowOffsetAt(scale)) > TIMELINE_AWAY_FROM_NOW
  /**
   * Records a settled vertical offset. `awayFromNow` is the timeline's own
   * measured answer and is authoritative; without it, the landing of Today's
   * now-scroll is "at now" (and calibrates the estimate) and anything else is
   * estimated.
   */
  const settleVerticalOffset = (offset: number, awayFromNow?: boolean) => {
    verticalOffsetRef.current = Number.isFinite(offset) ? offset : 0
    setHasSettledVerticalOffset(true)
    if (awayFromNow !== undefined) {
      todayScrollUntilRef.current = 0
      setTimelineAwayFromNow(awayFromNow)
      return
    }
    if (Date.now() <= todayScrollUntilRef.current) {
      todayScrollUntilRef.current = 0
      nowViewportAnchorRef.current =
        (minuteOfDayInZone(now, displayZone) * pixelsPerHour) / 60 -
        verticalOffsetRef.current
      setTimelineAwayFromNowState(false)
      return
    }
    if (measuredAwayRef.current) return
    setTimelineAwayFromNowState(
      estimateAwayFromNow(verticalOffsetRef.current, pixelsPerHour),
    )
  }
  // A display-zone change moves "now" on the timeline by the zone shift, so
  // an unmeasured judgement no longer holds: Today is offered again (the next
  // settle re-judges it) while rendering with the new zone.
  const [judgedZone, setJudgedZone] = useState(displayZone)
  if (judgedZone !== displayZone) {
    setJudgedZone(displayZone)
    if (hasSettledVerticalOffset && !hasMeasuredAway)
      setTimelineAwayFromNowState(true)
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
    // A zoom rescales both the offset and the now anchor.
    if (!measuredAwayRef.current)
      setTimelineAwayFromNowState(
        estimateAwayFromNow(
          verticalOffsetRef.current,
          settlement.pixelsPerHour,
        ),
      )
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
    /** The timeline's measured "away from now", authoritative over the estimate. */
    setTimelineAwayFromNow,
    setAgendaAwayFromToday,
    focusRequestVersion: state.focusRequests,
  }
}
