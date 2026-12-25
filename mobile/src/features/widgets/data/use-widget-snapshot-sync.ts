import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppState } from "react-native"

import {
  encodeExamOverrides,
  type EventDate,
  eventKey,
  eventRoute,
  parseExamOverrides,
  resolveLocale,
  startOfDayInZone,
  useCalendarEventsSnapshot,
  useExamOverrides,
} from "@/features/calendar/data"
import { useChecklistProgress } from "@/features/event-checklists"
import { useDisplayZone } from "@/features/settings/prefs"

import { useExamEventUids } from "./exam-uids"
import { setSnapshot } from "./native-bridge"
import {
  createWidgetSnapshotPublisher,
  type WidgetSnapshotSink,
} from "./publisher"
import {
  buildWidgetSnapshot,
  selectWidgetEvents,
  WIDGET_SNAPSHOT_HORIZON_DAYS,
} from "./snapshot"

const DAY_MS = 24 * 60 * 60 * 1000

const nativeSink: WidgetSnapshotSink = { setSnapshot }

/** The event-details route without its leading slash: `<scheme>://<path>`. */
export const widgetEventPath = (date: EventDate) =>
  (eventRoute(date) as string).slice(1)

/**
 * The native widgets drop ended events on their own, so this only has to move when
 * the app comes back to the foreground (a new day, a week of classes consumed while
 * closed), not every minute.
 */
function useForegroundNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setNow(new Date())
    })
    return () => subscription.remove()
  }, [])
  return now
}

/**
 * Keeps the home/lock screen widgets' snapshot in step with the local
 * schedule. It reads through the same reactive seams as Home (synced and
 * personal events, hidden events, calendar visibility, checklists), so any
 * SQLite or hidden-event change republishes; the publisher debounces bursts and
 * skips snapshots that would draw the same widget.
 */
export function useWidgetSnapshotSync({
  sink = nativeSink,
}: { sink?: WidgetSnapshotSink } = {}): void {
  const { i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const timeZone = useDisplayZone()
  const now = useForegroundNow()

  // From the start of the day, so a return on the same day reads nothing again. Two days
  // more than the horizon: `now` can be a day of 25 hours later than that start.
  const from = startOfDayInZone(now, timeZone)
  const source = useCalendarEventsSnapshot({
    from,
    to: new Date(from.getTime() + (WIDGET_SNAPSHOT_HORIZON_DAYS + 2) * DAY_MS),
  })
  const selected = selectWidgetEvents(source.events, now)
  const selectedUids = selected.map((event) => event.id)
  const checklistProgress = useChecklistProgress(
    selected.map(({ identity }) => eventKey(identity)),
  )
  const examUids = useExamEventUids(selectedUids)
  const examOverridesKey = encodeExamOverrides(useExamOverrides())

  const [publisher] = useState(() => createWidgetSnapshotPublisher(sink))
  useEffect(() => () => publisher.dispose(), [publisher])
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") publisher.flush()
    })
    return () => subscription.remove()
  }, [publisher])

  useEffect(() => {
    // Never publish before the first reads land: an empty snapshot would flash
    // "no classes" on every widget during startup.
    if (!source.ready) return
    // A failed read (e.g. user_calendars) yields an empty event list: keep the
    // last published snapshot rather than wiping every widget.
    if (source.error !== undefined) return
    publisher.schedule(
      buildWidgetSnapshot({
        now,
        events: source.events,
        checklistProgress,
        examUids,
        examOverrides: parseExamOverrides(examOverridesKey),
        locale,
        timeZone,
        eventPath: widgetEventPath,
      }),
    )
  }, [
    publisher,
    source.ready,
    source.error,
    source.events,
    checklistProgress,
    examUids,
    examOverridesKey,
    locale,
    timeZone,
    now,
  ])
}
