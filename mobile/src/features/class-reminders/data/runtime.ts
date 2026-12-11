import { useRouter } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppState } from "react-native"

import {
  addDaysInZone,
  eventRoute,
  resolveLocale,
  startOfDayInZone,
  useCalendarEventsSnapshot,
} from "@/features/calendar/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import { useNotificationPermissionStatus } from "@/features/notifications/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { recordUnknownError } from "@/firebase"
import { markNotificationNavigation } from "@/updates/reload-guard"

import {
  getInitialClassReminderResponse,
  installClassReminderPresentation,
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
// display zone, the language, the OS permission — or the app comes back to the
// foreground, then applies the plan to the OS after a short debounce. Applying
// is serialized (one reconcile at a time, the latest plan wins) and skipped when
// the plan did not change since the last successful apply.

const RECONCILE_DEBOUNCE_MS = 750

let lastAppliedSignature: string | null = null
let running: Promise<void> = Promise.resolve()

function apply(
  plan: readonly PlannedClassReminder[],
  signature: string,
  channelCopy: { name: string; description: string },
): void {
  running = running.then(async () => {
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

/** Test-only: forget the module-scoped apply state between cases. */
export function resetClassReminderRuntimeState(): void {
  lastAppliedSignature = null
  running = Promise.resolve()
}

function useForegroundNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") setNow(new Date())
    })
    return () => subscription.remove()
  }, [])
  return now
}

export function useClassRemindersSync(): void {
  const { t, i18n } = useTranslation()
  const prefs = useClassReminderPrefs()
  const zone = useDisplayZone()
  const locale = resolveLocale(i18n.language)
  const permission = useNotificationPermissionStatus()
  const now = useForegroundNow()

  // The read window: today's midnight → two days past the horizon (the last
  // evening briefing describes the day after the horizon). The event sources
  // key their live queries on the ISO bounds, so this is stable within a day.
  const from = startOfDayInZone(now, zone)
  const to = addDaysInZone(from, CLASS_REMINDER_HORIZON_DAYS + 2, zone)
  const snapshot = useCalendarEventsSnapshot({ from, to })
  const { uidHiddenEvents } = useHiddenEvents()
  const checklists = useUncheckedChecklistItems()
  const exams = useExamEventUids(from.toISOString(), to.toISOString())

  useEffect(() => {
    installClassReminderPresentation()
  }, [])

  const ready = snapshot.ready && checklists.ready && exams.ready
  // While the master switch is off — or the OS refuses notifications — the plan
  // is empty whatever else is loaded, so turning reminders off cancels
  // everything at once. Otherwise nothing is applied until every source has
  // loaded (an empty half-loaded plan would cancel valid reminders). An unknown
  // permission (its first read is still in flight) applies nothing either.
  const off =
    !prefs.enabled || permission === "denied" || permission === "not_determined"
  const plan = off
    ? []
    : planClassReminders({
        now,
        events: snapshot.events,
        hiddenUids: new Set(uidHiddenEvents),
        checklistsByEventUid: checklists.byEventUid,
        examUids: exams.uids,
        prefs,
        locale,
        zone,
        t,
      })
  const applicable = permission !== "unknown" && (off || ready)
  const signature = applicable
    ? plan.map((reminder) => reminder.id).join("\n")
    : null
  const channel = {
    name: t("classReminders.channel.name"),
    description: t("classReminders.channel.description"),
  }

  // The debounced apply reads the latest plan through a ref: the plan is a new
  // array every render, while the apply only needs to restart when its content
  // (the signature) changes. This effect runs first, so the ref is current.
  const latest = useRef({ plan, channel })
  useEffect(() => {
    latest.current = { plan, channel }
  })
  useEffect(() => {
    if (signature === null) return
    const timer = setTimeout(
      () => apply(latest.current.plan, signature, latest.current.channel),
      RECONCILE_DEBOUNCE_MS,
    )
    return () => clearTimeout(timer)
  }, [signature])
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
