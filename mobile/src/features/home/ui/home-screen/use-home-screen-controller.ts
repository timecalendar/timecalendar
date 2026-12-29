import { toExamOverridesLookup } from "@timecalendar/client-core/exams"
import { router } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Share } from "react-native"

import { useIsOnline } from "@/api/query-managers"
import { haptics } from "@/design"
import { useActivityState } from "@/features/activity/data"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  addDaysInZone,
  type CalendarEvent,
  dayKey,
  displayEventTitle,
  eventKey,
  formatEventDateRange,
  isExamCalendarEvent,
  personalEventFormRoute,
  resolveLocale,
  startOfDayInZone,
  useCalendarClock,
  useCalendarEventsSnapshot,
  useExamOverrides,
  useSyncCalendars,
} from "@/features/calendar/data"
import { useFirstDownload } from "@/features/calendar/ui/first-download-notice"
import { useChecklistProgress } from "@/features/event-checklists"
import { useHideActions } from "@/features/hidden-events/data"
import {
  agendaFocus,
  classesRemain,
  dayCounts,
  eventsForDay,
  formatHomeDate,
  formatHomeFullDate,
  homeGreetingPhase,
  homeMode,
  homeSyncStatus,
  homeUpdatedAt,
  lastTimedEnd,
  latestCalendarUpdate,
  NEXT_DAY_PREVIEW_MAX,
  nextActiveDay,
  nextDayPreview,
  singleSchoolName,
  splitDayEvents,
  splitFinished,
  useExamTypeUids,
} from "@/features/home/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { checkAccount } from "@/features/sync/data/pull"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { useWorkspaceNavigation } from "@/workspace"

// How far ahead Home reads: today plus the next active day, which may sit
// past a weekend or a short holiday.
export const FUTURE_WINDOW_DAYS = 14

function useReadyEvents(
  range: Parameters<typeof useCalendarEventsSnapshot>[0],
) {
  const snapshot = useCalendarEventsSnapshot(range)
  // Until the snapshot is ready (its subject overrides included) its events
  // carry raw feed titles, so Home keeps the last ready list instead: a renamed
  // course never flashes its feed title, and a day rollover does not blank the
  // screen. The revision (not array identity) marks a new ready read.
  const [lastReady, setLastReady] = useState<{
    revision: string | undefined
    events: readonly CalendarEvent[]
  }>({ revision: undefined, events: [] })
  if (snapshot.ready && snapshot.revision !== lastReady.revision) {
    setLastReady({ revision: snapshot.revision, events: snapshot.events })
  }
  const eventsLoaded = snapshot.ready || lastReady.revision !== undefined
  // A mutable copy for the home selectors (as the list read returned it).
  // The React Compiler memoizes these derivations; no manual useMemo.
  const events = [...(snapshot.ready ? snapshot.events : lastReady.events)]
  return { events, eventsLoaded }
}

export function useHomeScreenController() {
  const { t, i18n } = useTranslation()
  const workspaceNav = useWorkspaceNavigation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  // The calendar's minute-aligned clock (G3-M9): it also recomputes on every
  // return to the foreground, so Home is never a stale "today" after the phone
  // slept overnight — iOS/Android suspend JS timers in the background, so a
  // focus-only timer would keep yesterday's day until its next late tick.
  const now = useCalendarClock()

  const from = startOfDayInZone(now, displayZone)
  const to = addDaysInZone(from, FUTURE_WINDOW_DAYS, displayZone)
  const range = {
    from,
    to,
    civilFromDay: dayKey(from, displayZone),
    civilToDay: dayKey(to, displayZone),
  }
  const { events, eventsLoaded } = useReadyEvents(range)
  const todayEvents = eventsForDay(events, now, displayZone)
  const { allDay, timed } = splitDayEvents(todayEvents, displayZone)
  const { finished, remaining } = splitFinished(timed, now)
  const focus = agendaFocus(timed, now)
  const counts = dayCounts(timed)
  const nextDay = nextActiveDay(events, now, displayZone)
  const userCalendars = useUserCalendarsSnapshot()
  const activity = useActivityState()
  const calendarsFailed = userCalendars.error !== undefined
  const calendarCount = userCalendars.calendars.length
  const hasTimetable = calendarCount > 0
  const schoolName = singleSchoolName(userCalendars.calendars)
  const dayEnd = lastTimedEnd(timed)
  // Today stays active while a synced class remains (or, for personal-only
  // students with no timetable, while any timed event remains). Once the
  // academic day ends, the next active school day moves into the top calendar
  // surface while any remaining evening personal event stays labeled above it.
  const activeToday = hasTimetable
    ? classesRemain(remaining)
    : remaining.length > 0
  const nextDayPrimary = nextDay !== undefined && !activeToday
  const nextDayShown =
    nextDay === undefined
      ? undefined
      : {
          day: nextDay,
          primary: nextDayPrimary,
          preview: nextDayPreview(nextDay, displayZone, NEXT_DAY_PREVIEW_MAX),
        }
  const listedEvents = [
    ...todayEvents,
    ...(nextDayShown === undefined || !nextDayShown.primary
      ? []
      : [...nextDayShown.preview.allDay, ...nextDayShown.preview.timed]),
  ]
  const checklistProgress = useChecklistProgress(
    listedEvents.map(({ identity }) => eventKey(identity)),
  )
  // The canonical exam detector: local overrides first, then server type/keywords.
  const examTypeUids = useExamTypeUids(from, to)
  const examOverrides = toExamOverridesLookup(useExamOverrides())
  const examIds = new Set<string>()
  for (const event of listedEvents) {
    if (isExamCalendarEvent(event, examTypeUids, examOverrides)) {
      examIds.add(event.id)
    }
  }

  const { sync: syncCalendars, isSyncing, isError } = useSyncCalendars()
  const isOnline = useIsOnline()
  const mode = homeMode({
    calendarsReady: userCalendars.ready,
    calendarsFailed,
    calendarCount,
    eventsLoaded,
    eventCount: events.length,
  })
  // Gated on a successful read: a failed one is not a device holding nothing.
  const needsCalendar =
    userCalendars.ready && !calendarsFailed && calendarCount === 0
  const syncStatus = homeSyncStatus({ isOnline, isError, calendarCount })
  const download = useFirstDownload(userCalendars.calendars)
  const updatedAt = latestCalendarUpdate(
    userCalendars.calendars.filter(
      (c) => !c.awaitingClasses && (!download || c.visible),
    ),
  )
  const freshAt = download
    ? undefined
    : homeUpdatedAt({ syncStatus, calendarCount, updatedAt })

  const { hideByUid, failed: hideFailed } = useHideActions()

  const sync = () => void syncCalendars()
  // Pull-to-refresh ticks like the system lists do when the spinner arms.
  const refresh = () => {
    haptics.selection()
    sync()
    checkAccount()
  }
  const openEvent = (event: CalendarEvent) =>
    workspaceNav.openEvent(event.identity, {
      dayKey: dayKey(event.startsAt, displayZone),
    })
  // No haptic: Add only navigates (the haptics contract skips navigation).
  const addEvent = () => workspaceNav.openPersonalEventForm()
  const addTask = () => router.push("/task-add")
  // The row context menu's commands (open, edit, share, hide) — the same
  // actions event details offers, one long-press away.
  const editEvent = (event: CalendarEvent) =>
    router.push(personalEventFormRoute(event.identity))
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
    workspaceNav.openCalendar(dayKey(day, displayZone))
  const openTasks = () => workspaceNav.openTasks()
  const openActivity = () => workspaceNav.openActivity()

  const greetingPhase = homeGreetingPhase(now, displayZone)
  const greeting = t(`home.greeting.${greetingPhase}`)

  return {
    now,
    locale,
    displayZone,
    uses24HourClock,
    title: formatHomeDate(now, locale, displayZone),
    greeting,
    fullDate: formatHomeFullDate(now, locale, displayZone),
    schoolName,
    dayEnd,
    activeToday,
    unreadActivityCount: hasTimetable ? activity.unreadCount : 0,
    mode,
    counts,
    allDay,
    finished,
    remaining,
    focus,
    examIds,
    checklistProgress,
    nextDay,
    nextDayShown,
    hasTimetable,
    calendars: userCalendars.calendars,
    download,
    needsCalendar,
    calendarsFailed,
    syncStatus,
    updatedAt,
    freshAt,
    isSyncing,
    sync,
    refresh,
    eventCommands: {
      open: openEvent,
      edit: editEvent,
      share: shareEvent,
      hide: hideEvent,
    },
    hideFailed,
    addEvent,
    addTask,
    importCalendar,
    openCalendar,
    openTasks,
    openActivity,
  }
}

export type HomeScreenController = ReturnType<typeof useHomeScreenController>
