import { setScreenshotClockOverride } from "@/config/screenshot-mode"
import { isDevVariant } from "@/config/variant"
import {
  calendarEvents,
  db,
  newId,
  resetBackendDatabase,
  writeDeviceData,
} from "@/db"
import {
  CHANGELOG_VERSION,
  setChangelogSeenVersion,
} from "@/features/changelog"
import { importTasks } from "@/features/event-checklists/data"
import {
  setCalendarView,
  setCalendarZoomPixelsPerHour,
  setLanguagePreference,
  setShowWeekends,
  setThemePreference,
  setTimezonePreference,
} from "@/features/settings/prefs"
import i18n from "@/i18n"
import { remove, setBoolean, STORAGE_KEYS } from "@/storage"

import {
  buildScreenshotDataset,
  SCREENSHOT_NOW_ISO,
  SCREENSHOT_TIMEZONE,
  type ScreenshotLocale,
  type ScreenshotTheme,
} from "./screenshot-fixture"

const DEFAULT_SCREENSHOT_ZOOM = 74

export interface SeedScreenshotOptions {
  locale: ScreenshotLocale
  theme: ScreenshotTheme
}

/**
 * Replaces local timetable data and preferences with the deterministic,
 * localized Computer Science student dataset used for website/store captures.
 * Strictly inert outside the development variant.
 */
export async function seedScreenshotShowcase({
  locale,
  theme,
}: SeedScreenshotOptions): Promise<boolean> {
  if (!isDevVariant()) return false

  const dataset = buildScreenshotDataset(locale)

  resetBackendDatabase()
  db.transaction((tx) => {
    if (dataset.events.length > 0) {
      tx.insert(calendarEvents)
        .values([...dataset.events])
        .run()
    }
    writeDeviceData(
      [
        ...dataset.calendars.map((calendar) => ({
          do: "create" as const,
          kind: "calendar" as const,
          record: newId(),
          fields: { name: calendar.name, visible: true },
          calendar,
        })),
        ...dataset.personalEvents.map((event) => ({
          do: "create" as const,
          kind: "personalEvent" as const,
          ...event,
        })),
      ],
      { tx },
    )
    importTasks(
      tx,
      dataset.checklistItems.map((task) => ({
        uuid: task.uuid,
        eventUid: task.eventUid,
        text: task.content,
        done: task.isChecked,
        order: task.order,
        createdAt: task.createdAt ?? null,
        updatedAt: task.updatedAt ?? null,
      })),
    )
  })

  remove(STORAGE_KEYS.hiddenEvents)
  remove(STORAGE_KEYS.examOverrides)
  setBoolean(STORAGE_KEYS.firstLaunchOnboardingHandled, true)
  setChangelogSeenVersion(CHANGELOG_VERSION)
  setTimezonePreference(SCREENSHOT_TIMEZONE)
  setCalendarView("week")
  setShowWeekends(false)
  setCalendarZoomPixelsPerHour(DEFAULT_SCREENSHOT_ZOOM)
  setThemePreference(theme)
  setLanguagePreference(locale)
  setScreenshotClockOverride(SCREENSHOT_NOW_ISO)
  await i18n.changeLanguage(locale)

  return true
}

/** Clears the frozen screenshot clock and seeded demo dataset. */
export function resetScreenshotShowcase(): boolean {
  if (!isDevVariant()) return false

  setScreenshotClockOverride(null)
  resetBackendDatabase()
  remove(STORAGE_KEYS.hiddenEvents)
  remove(STORAGE_KEYS.examOverrides)
  return true
}
