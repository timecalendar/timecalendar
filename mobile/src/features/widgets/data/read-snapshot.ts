import {
  eventKey,
  readCalendarEvents,
  readMarkBook,
  resolveLocale,
} from "@/features/calendar/data"
import { readChecklistProgress } from "@/features/event-checklists"
import {
  getTimezonePreference,
  resolveTimezone,
} from "@/features/settings/prefs"
import i18n from "@/i18n"

import { readExamEventUids } from "./exam-uids"
import {
  buildWidgetSnapshot,
  selectWidgetEvents,
  widgetRange,
  type WidgetSnapshotV1,
} from "./snapshot"
import { widgetEventPath } from "./use-widget-snapshot-sync"

/**
 * The snapshot that `useWidgetSnapshotSync` publishes, read once and without React. It
 * throws when the database cannot be read: keep the last snapshot then. After a write, let
 * one turn pass first: the database tells its changes a moment later, and the tasks are
 * only read again then.
 */
export function readWidgetSnapshot(now = new Date()): WidgetSnapshotV1 {
  const timeZone = resolveTimezone(getTimezonePreference())
  const events = readCalendarEvents(widgetRange(now, timeZone))
  const selected = selectWidgetEvents(events, now)
  return buildWidgetSnapshot({
    now,
    events,
    checklistProgress: readChecklistProgress(
      selected.map(({ identity }) => eventKey(identity)),
    ),
    examUids: readExamEventUids(selected.map(({ id }) => id)),
    examOverrides: readMarkBook().exams,
    locale: resolveLocale(i18n.language),
    timeZone,
    eventPath: widgetEventPath,
  })
}
