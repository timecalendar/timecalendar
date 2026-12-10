import { router } from "expo-router"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import {
  addDaysInZone,
  type CalendarEvent,
  dayKey,
  eventRoute,
  personalEventFormRoute,
  resolveLocale,
  startOfDayInZone,
  useCalendarClock,
  useCalendarEvents,
  useSyncCalendars,
} from "@/features/calendar/data"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { useChecklistProgress } from "@/features/event-checklists"
import {
  dayCaption,
  dynamicHourRange,
  eventsForDay,
  greetingSelection,
  nextActiveDay,
  remainingEvents,
  splitDayEvents,
} from "@/features/home/data"
import { useDisplayZone } from "@/features/settings/prefs"

const FUTURE_WINDOW_DAYS = 14

export function useHomeScreenController() {
  const { i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  // The calendar's minute-aligned clock (G3-M9): it also recomputes on every
  // return to the foreground, so Home is never a stale "today" after the phone
  // slept overnight — iOS/Android suspend JS timers in the background, so the
  // old focus-only timer kept yesterday's day until its next late tick.
  const now = useCalendarClock()

  const from = startOfDayInZone(now, displayZone)
  const to = addDaysInZone(from, FUTURE_WINDOW_DAYS, displayZone)
  const range = {
    from,
    to,
    civilFromDay: dayKey(from, displayZone),
    civilToDay: dayKey(to, displayZone),
  }
  const events = useCalendarEvents(range)
  const todayEvents = useMemo(
    () => eventsForDay(events, now, displayZone),
    [events, now, displayZone],
  )
  const todayEventUids = useMemo(
    () => todayEvents.map((event) => event.id),
    [todayEvents],
  )
  const checklistProgress = useChecklistProgress(todayEventUids)
  const { allDay, timed } = useMemo(
    () => splitDayEvents(todayEvents),
    [todayEvents],
  )
  const upcoming = useMemo(() => remainingEvents(timed, now), [timed, now])
  const nextDay = useMemo(
    () => nextActiveDay(events, now, displayZone),
    [events, now, displayZone],
  )
  const hourRange = useMemo(
    () => dynamicHourRange(timed, now, displayZone),
    [timed, now, displayZone],
  )
  const caption = useMemo(
    () => dayCaption(todayEvents, now),
    [todayEvents, now],
  )
  const greeting = useMemo(() => greetingSelection(now), [now])
  const { sync: syncCalendars, isSyncing, isError } = useSyncCalendars()
  const userCalendars = useUserCalendarsSnapshot()
  // Gated on the first live read so the callout never flashes before it lands.
  const needsCalendar =
    userCalendars.ready && userCalendars.calendars.length === 0

  const sync = () => void syncCalendars()
  const openEvent = (event: CalendarEvent) => router.push(eventRoute(event.id))
  const addEvent = () => router.push(personalEventFormRoute())
  // Straight to the institution step, like calendar management's Add: the
  // welcome carousel is first-launch framing, not an import entry (G3-C1).
  const importCalendar = () =>
    router.push({ pathname: "/onboarding/school", params: { source: "home" } })
  const openCalendar = (day: Date) =>
    router.push({
      pathname: "/calendar",
      params: { focusDate: dayKey(day, displayZone) },
    })

  return {
    now,
    locale,
    displayZone,
    todayEvents,
    checklistProgress,
    allDay,
    timed,
    upcoming,
    nextDay,
    hourRange,
    caption,
    greeting,
    sync,
    isSyncing,
    isError,
    openEvent,
    addEvent,
    openCalendar,
    needsCalendar,
    importCalendar,
  }
}
