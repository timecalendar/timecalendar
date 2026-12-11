import { useRouter } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppState } from "react-native"

import {
  addDaysInZone,
  dayKey,
  eventRoute,
  resolveLocale,
  startOfDayInZone,
  toExamOverridesLookup,
  useCalendarEventsSnapshot,
  useExamOverrides,
} from "@/features/calendar/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import { useNotificationPermissionStatus } from "@/features/notifications/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { recordUnknownError } from "@/firebase"
import { markNotificationNavigation } from "@/updates/reload-guard"

import {
  cancelClassReminder,
  ensureClassReminderChannel,
  getInitialClassReminderResponse,
  installClassReminderPresentation,
  listScheduledClassReminderIds,
  type NotificationResponse,
  onClassReminderResponse,
  parseClassReminderPayload,
} from "./native"
import {
  CLASS_REMINDER_HORIZON_DAYS,
  type PlannedClassReminder,
  planClassReminders,
} from "./planner"
import { useClassReminderPrefs } from "./prefs"
import {
  createNativeClassReminderPort,
  reconcileClassReminders,
} from "./scheduler"
import { useExamEventUids, useUncheckedChecklistItems } from "./sources"

// The reactive reconciliation runtime, mounted once in the root layout. It
// re-plans whenever an input changes — synced or personal events (the shared
// events source), checklist items, hidden events, the reminder prefs, the
// display zone, the language, the OS permission — when the app comes back to
// the foreground, and on a periodic clock tick, then applies the plan to the OS
// after a short debounce. The plan that is applied is rebuilt from a FRESH
// clock at apply time, so an app left open across a reminder or past midnight
// never re-schedules what already went by. Applying is serialized (one
// reconcile at a time, the latest plan wins) and skipped when the applied plan
// did not change since the last SUCCESSFUL apply — a failure retries on the
// next trigger (a foreground, a tick, any input change).

const RECONCILE_DEBOUNCE_MS = 750
/** Re-plan this often while mounted (also crosses midnight). */
const CLOCK_TICK_MS = 15 * 60_000

type PlanBuilder = (now: Date) => readonly PlannedClassReminder[]

let lastAppliedSignature: string | null = null
let running: Promise<void> = Promise.resolve()

function signatureOf(plan: readonly PlannedClassReminder[]): string {
  return plan.map((reminder) => reminder.id).join("\n")
}

function apply(
  build: PlanBuilder,
  channelCopy: { name: string; description: string },
): void {
  running = running.then(async () => {
    const plan = build(new Date())
    const signature = signatureOf(plan)
    if (signature === lastAppliedSignature) return
    try {
      await reconcileClassReminders(
        plan,
        createNativeClassReminderPort(channelCopy),
      )
      lastAppliedSignature = signature
    } catch (error) {
      recordUnknownError(error, "class-reminders/reconcile")
    }
  })
}

/**
 * Cancels every pending `tc-class-reminder:*` notification — the environment
 * reset path, so no reminder planned from the previous backend's schedule can
 * fire after a switch. It runs on the apply queue, after any reconcile already
 * in flight (the runtime unmounts during a reset, but an apply that started
 * before keeps running), so nothing it schedules survives the wipe. Nothing
 * outside the namespace is read or cancelled. Rejects when the OS call fails.
 */
export function cancelAllClassReminders(): Promise<void> {
  const cancelled = running.then(async () => {
    // Whatever the next plan is, it must be applied in full again.
    lastAppliedSignature = null
    const ids = await listScheduledClassReminderIds()
    await Promise.all(ids.map((id) => cancelClassReminder(id)))
  })
  running = cancelled.catch(() => undefined)
  return cancelled
}

/** Test-only: forget the module-scoped apply state between cases. */
export function resetClassReminderRuntimeState(): void {
  lastAppliedSignature = null
  running = Promise.resolve()
}

/** Test-only: settle the serialized apply queue. */
export function settleClassReminderRuntime(): Promise<void> {
  return running
}

function useClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let lastState = AppState.currentState
    let tick: ReturnType<typeof setInterval> | undefined
    const startTick = () => {
      if (tick !== undefined) return
      tick = setInterval(() => setNow(new Date()), CLOCK_TICK_MS)
    }
    const stopTick = () => {
      if (tick === undefined) return
      clearInterval(tick)
      tick = undefined
    }
    if (lastState === "active") startTick()
    const subscription = AppState.addEventListener("change", (next) => {
      const returningFromBackground = lastState === "background"
      lastState = next
      if (next === "active") {
        startTick()
        if (returningFromBackground) setNow(new Date())
      } else {
        stopTick()
      }
    })
    return () => {
      subscription.remove()
      stopTick()
    }
  }, [])
  return now
}

/**
 * Lightweight reconciliation when class reminders are turned off: avoids
 * mounting the 7 SQLite live queries and 15-minute interval while still
 * cancelling any previously scheduled reminders once OS permission is known.
 */
export function useClassRemindersDisabledSync(): void {
  const { t } = useTranslation()
  const permission = useNotificationPermissionStatus()

  useEffect(() => {
    installClassReminderPresentation()
  }, [])

  const channelName = t("classReminders.channel.name")
  const channelDescription = t("classReminders.channel.description")
  useEffect(() => {
    if (permission === "unknown" || lastAppliedSignature === "") return
    const timer = setTimeout(
      () =>
        apply(() => [], {
          name: channelName,
          description: channelDescription,
        }),
      RECONCILE_DEBOUNCE_MS,
    )
    return () => clearTimeout(timer)
  }, [permission, channelName, channelDescription])
}

export function useClassRemindersSync(): void {
  const { t, i18n } = useTranslation()
  const prefs = useClassReminderPrefs()
  const zone = useDisplayZone()
  const locale = resolveLocale(i18n.language)
  const permission = useNotificationPermissionStatus()
  const now = useClock()

  // The read window: today's midnight → two days past the horizon (the last
  // evening briefing describes the day after the horizon). The event sources
  // key their live queries on the ISO bounds, so this is stable within a day.
  const from = startOfDayInZone(now, zone)
  const to = addDaysInZone(from, CLASS_REMINDER_HORIZON_DAYS + 2, zone)
  // The civil bounds are the DISPLAY zone's days: left to default, they read
  // the UTC day of each bound, which for a UTC+ zone (Paris midnight is 23:00Z
  // the day before) ends one day early and drops the last day's all-day exam.
  const civilFromDay = dayKey(from, zone)
  const civilToDay = dayKey(to, zone)
  const snapshot = useCalendarEventsSnapshot({
    from,
    to,
    civilFromDay,
    civilToDay,
  })
  const { uidHiddenEvents } = useHiddenEvents()
  const examOverrides = toExamOverridesLookup(useExamOverrides())
  const checklists = useUncheckedChecklistItems()
  const exams = useExamEventUids({
    fromIso: from.toISOString(),
    toIso: to.toISOString(),
    fromDay: civilFromDay,
    toDay: civilToDay,
  })

  useEffect(() => {
    installClassReminderPresentation()
  }, [])

  // A failed read (e.g. user_calendars) yields a "ready" but empty event list:
  // applying that plan would cancel every scheduled reminder, so an errored
  // snapshot is never ready.
  const ready =
    snapshot.ready &&
    snapshot.error === undefined &&
    checklists.ready &&
    exams.ready
  // While the master switch is off — or the OS refuses notifications — the plan
  // is empty whatever else is loaded, so turning reminders off cancels
  // everything at once. Otherwise nothing is applied until every source has
  // loaded (an empty half-loaded plan would cancel valid reminders). An unknown
  // permission (its first read is still in flight) applies nothing either.
  const off =
    !prefs.enabled || permission === "denied" || permission === "not_determined"
  const hiddenUids = new Set(uidHiddenEvents)
  const build: PlanBuilder = (at) =>
    off
      ? []
      : planClassReminders({
          now: at,
          events: snapshot.events,
          hiddenUids,
          checklistsByEventUid: checklists.byEventUid,
          examUids: exams.uids,
          examOverrides,
          prefs,
          locale,
          zone,
          t,
        })
  const applicable = permission !== "unknown" && (off || ready)
  // What triggers an apply: the plan's content as of this render's clock.
  const signature = applicable ? signatureOf(build(now)) : null
  const channel = {
    name: t("classReminders.channel.name"),
    description: t("classReminders.channel.description"),
  }

  // Android shows the channel's name and description in the system settings,
  // and only a channel write re-localizes them: re-apply the copy whenever the
  // language changes, not only when a new reminder happens to be scheduled.
  // Before the opt-in there is no channel to re-localize (none is created).
  const { name: channelName, description: channelDescription } = channel
  useEffect(() => {
    if (!prefs.enabled) return
    ensureClassReminderChannel({
      name: channelName,
      description: channelDescription,
    }).catch((error: unknown) => {
      recordUnknownError(error, "class-reminders/channel")
    })
  }, [prefs.enabled, channelName, channelDescription])

  // The debounced apply reads the latest inputs through a ref: they are new
  // objects every render, while the apply only restarts when the plan content
  // or the clock (a foreground or a tick — the retry path) changes. This effect
  // runs first, so the ref is current when the timer fires.
  const latest = useRef({ build, channel })
  useEffect(() => {
    latest.current = { build, channel }
  })
  const clock = now.getTime()
  useEffect(() => {
    if (signature === null) return
    const timer = setTimeout(
      () => apply(latest.current.build, latest.current.channel),
      RECONCILE_DEBOUNCE_MS,
    )
    return () => clearTimeout(timer)
  }, [signature, clock])
}

function responseKey(response: NotificationResponse): string {
  return `${response.notification.request.identifier}@${response.notification.date}`
}

/**
 * Routes a tap on a class reminder: a class reminder opens the class's
 * details, the evening briefing opens Home. Taps on anything else (FCM schedule
 * pushes keep their own router in the notifications feature) are ignored. The
 * cold-start tap is read once after the navigator mounts; a response seen twice
 * (the listener and the cold-start read) navigates once.
 */
export function useClassReminderTapRouting(): void {
  const router = useRouter()
  const handled = useRef(new Set<string>())
  const coldStartHandled = useRef(false)

  useEffect(() => {
    let mounted = true
    function route(response: NotificationResponse): void {
      const key = responseKey(response)
      if (handled.current.has(key)) return
      const target = parseClassReminderPayload(
        response.notification.request.identifier,
        response.notification.request.content.data,
      )
      if (target === null) return
      handled.current.add(key)
      markNotificationNavigation()
      if (target.kind === "event") router.push(eventRoute(target.uid))
      else router.navigate("/")
    }

    const unsubscribe = onClassReminderResponse(route)
    if (!coldStartHandled.current) {
      coldStartHandled.current = true
      void getInitialClassReminderResponse()
        .then((response) => {
          if (response !== null && mounted) route(response)
        })
        .catch(() => {})
    }
    return () => {
      mounted = false
      unsubscribe()
    }
  }, [router])
}
