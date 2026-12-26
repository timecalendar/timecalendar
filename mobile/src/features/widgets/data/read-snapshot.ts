import {
  eventKey,
  readCalendarEvents,
  readMarkBook,
  resolveLocale,
} from "@/features/calendar/data"
import { loadChecklistProgress } from "@/features/event-checklists"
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
 * The snapshot that `useWidgetSnapshotSync` publishes, read once and without React, from
 * the database as it is now. It throws when the database cannot be read: keep the last
 * snapshot then.
 */
export function readWidgetSnapshot(now = new Date()): WidgetSnapshotV1 {
  const timeZone = resolveTimezone(getTimezonePreference())
  const { hidden, exams } = readMarkBook()
  const events = readCalendarEvents(widgetRange(now, timeZone), hidden)
  const selected = selectWidgetEvents(events, now)
  return buildWidgetSnapshot({
    now,
    events,
    checklistProgress: loadChecklistProgress(
      selected.map(({ identity }) => eventKey(identity)),
    ),
    examUids: readExamEventUids(selected.map(({ id }) => id)),
    examOverrides: exams,
    locale: resolveLocale(i18n.language),
    timeZone,
    eventPath: widgetEventPath,
  })
}
