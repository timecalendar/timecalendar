import { readUserCalendars } from "@/features/calendar-sources/data"
import { resolveLocale } from "@/features/calendar/data"
import {
  getTimezonePreference,
  resolveTimezone,
} from "@/features/settings/prefs"
import {
  readShownEvents,
  type SharedTimetableSnapshot,
} from "@/features/widgets/data"
import i18n from "@/i18n"

import { watchRange, type WatchTimetable } from "./build-document"

/** How the student reads the hours, on the phone and on the watch. */
export const readLanguageAndZone = () => ({
  locale: resolveLocale(i18n.language),
  timeZone: resolveTimezone(getTimezonePreference()),
})

/**
 * What the document is made of, from the database as it is now: the reading of the widgets,
 * for more days. It throws when the database cannot be read: the watch keeps what it has.
 */
export function readWatchTimetable(
  now: Date,
  snapshot?: SharedTimetableSnapshot,
): WatchTimetable {
  const languageAndZone = readLanguageAndZone()
  return {
    ...readShownEvents(watchRange(now, languageAndZone.timeZone), {
      withWrongHours: true,
      snapshot,
    }),
    ...languageAndZone,
    now,
    calendars: readUserCalendars(),
  }
}
