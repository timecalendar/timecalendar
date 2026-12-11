import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppState } from "react-native"

import {
  addDaysInZone,
  dayKey,
  encodeExamOverrides,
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

const nativeSink: WidgetSnapshotSink = { setSnapshot }

/** The event-details route without its leading slash: `<scheme>://<path>`. */
export const widgetEventPath = (uid: string) =>
  (eventRoute(uid) as string).slice(1)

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
  const [now, setNow] = useState(() => new Date())

  // Anchor the SQLite read range to the display zone's day boundaries (+2 days
  // covers the full 7-day horizon across every DST transition) so foreground
  // returns on the same day keep the live-query deps stable without tearing
  // down and re-running SQLite queries. `selectWidgetEvents` still filters
  // against exact `now`.
  const from = startOfDayInZone(now, timeZone)
  const to = addDaysInZone(from, WIDGET_SNAPSHOT_HORIZON_DAYS + 2, timeZone)
  const source = useCalendarEventsSnapshot({
    from,
    to,
    civilFromDay: dayKey(from, timeZone),
    civilToDay: dayKey(to, timeZone),
  })
  const selectedEvents = selectWidgetEvents(source.events, now)
  const selectedUids = selectedEvents.map((event) => event.id)
  const checklistProgress = useChecklistProgress(selectedUids)
  const examUids = useExamEventUids(selectedUids)
  const examOverridesKey = encodeExamOverrides(useExamOverrides())

  const [publisher] = useState(() => createWidgetSnapshotPublisher(sink))
  const lastAppState = useRef(AppState.currentState)
  useEffect(() => () => publisher.dispose(), [publisher])
  useEffect(() => {
    lastAppState.current = AppState.currentState
    const subscription = AppState.addEventListener("change", (state) => {
      const returningFromBackground = lastAppState.current === "background"
      lastAppState.current = state
      if (state !== "active") {
        publisher.flush()
      } else if (returningFromBackground) {
        setNow(new Date())
      }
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
        events: selectedEvents,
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
    selectedEvents,
    checklistProgress,
    examUids,
    examOverridesKey,
    locale,
    timeZone,
    now,
  ])
}
