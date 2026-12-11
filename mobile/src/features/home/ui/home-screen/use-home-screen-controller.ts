import { router } from "expo-router"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Share } from "react-native"

import { haptics } from "@/design"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  addDaysInZone,
  type CalendarEvent,
  dayKey,
  displayEventTitle,
  eventRoute,
  formatEventDateRange,
  personalEventFormRoute,
  resolveLocale,
  startOfDayInZone,
  useCalendarClock,
  useCalendarEvents,
  useSyncCalendars,
} from "@/features/calendar/data"
import { useChecklistProgress } from "@/features/event-checklists"
import { useHideActions } from "@/features/hidden-events/data"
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
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

const FUTURE_WINDOW_DAYS = 14

export function useHomeScreenController() {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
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
    () => splitDayEvents(todayEvents, displayZone),
    [todayEvents, displayZone],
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
    () => dayCaption(todayEvents, now, displayZone),
    [todayEvents, now, displayZone],
  )
  const greeting = useMemo(() => greetingSelection(now), [now])
  const { sync: syncCalendars, isSyncing, isError } = useSyncCalendars()
  const userCalendars = useUserCalendarsSnapshot()
  // Gated on the first live read so the callout never flashes before it lands.
  const needsCalendar =
    userCalendars.ready && userCalendars.calendars.length === 0

  const { hideByUid, failed: hideFailed } = useHideActions()

  const sync = () => void syncCalendars()
  // Pull-to-refresh ticks like the system lists do when the spinner arms.
  const refresh = () => {
    haptics.selection()
    sync()
  }
  const openEvent = (event: CalendarEvent) => router.push(eventRoute(event.id))
  // No haptic: Add only navigates (the haptics contract skips navigation).
  const addEvent = () => router.push(personalEventFormRoute())
  // The tile context menu's commands (open, edit, share, hide) — the same
  // actions event details offers, one long-press away.
  const editEvent = (event: CalendarEvent) =>
    router.push(personalEventFormRoute(event.id))
  const shareEvent = (event: CalendarEvent) => {
    const lines = [
      displayEventTitle(event.title, t("calendar.event.noTitle")),
      formatEventDateRange(
        event.startsAt,
        event.endsAt,
        locale,
        event.allDay,
        displayZone,
        uses24HourClock,
      ),
      event.location,
    ].filter((line): line is string => line !== undefined && line.length > 0)
    void Share.share({ message: lines.join("\n") }).catch(() => undefined)
  }
  // Hide this occurrence, as event details does: a direct command, reversible
  // from Settings → Hidden events, so no confirmation.
  const hideEvent = (event: CalendarEvent) => void hideByUid(event.id)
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
    refresh,
    isSyncing,
    isError,
    openEvent,
    eventCommands: {
      open: openEvent,
      edit: editEvent,
      share: shareEvent,
      hide: hideEvent,
    },
    hideFailed,
    addEvent,
    openCalendar,
    needsCalendar,
    importCalendar,
  }
}
