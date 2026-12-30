import { resolveLocale } from "@/features/calendar/data"
import {
  getTimezonePreference,
  resolveTimezone,
} from "@/features/settings/prefs"
import i18n from "@/i18n"

import { readShownEvents, type SharedTimetableSnapshot } from "./shown-events"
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
export function readWidgetSnapshot(
  now = new Date(),
  snapshot?: SharedTimetableSnapshot,
): WidgetSnapshotV1 {
  const timeZone = resolveTimezone(getTimezonePreference())
  return buildWidgetSnapshot({
    ...readShownEvents(widgetRange(now, timeZone), {
      select: (events) => selectWidgetEvents(events, now),
      snapshot,
    }),
    now,
    locale: resolveLocale(i18n.language),
    timeZone,
    eventPath: widgetEventPath,
  })
}
