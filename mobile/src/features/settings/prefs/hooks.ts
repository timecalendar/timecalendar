import { useCalendars } from "expo-localization"
import { useCallback } from "react"

import i18n from "@/i18n"
import {
  useParsedStoredString,
  useStoredBoolean,
  useStoredNumber,
} from "@/storage"

import {
  classifyTimezonePreference,
  parseTimezonePreference,
  resolveLanguage,
  resolveTimezone,
  setCalendarView,
  setCalendarZoomPixelsPerHour,
  setLanguagePreference,
  setShowWeekends,
  setStartupTab,
  setThemePreference,
  setTimezonePreference,
} from "./store"
import {
  type CalendarPreferenceBucket,
  type CalendarView,
  type LanguagePreference,
  parseCalendarView,
  parseCalendarZoomPixelsPerHour,
  parseLanguagePreference,
  parseRegularCalendarView,
  parseStartupTab,
  parseThemePreference,
  SETTINGS_KEYS,
  type StartupTab,
  type ThemePreference,
  type TimezonePreference,
  type TimezonePreferenceRead,
} from "./types"

// Reactive preference hooks. Each reads through the seam's reactive
// useStoredString (so a change re-renders consumers) and validates the raw
// string into the typed union. setPreference persists through the imperative
// store (one write path; the reactive read picks the change up).
//
// The @/i18n instance is imported here (the hooks layer), not in the pure
// store — so the i18n startup read stays cycle-free (@/i18n init → store →
// @/storage; the store never reaches the i18n instance). hooks.ts → @/i18n →
// store is a clean DAG: the store imports neither hooks nor the i18n instance,
// so no cycle closes (D5).

export function useThemePreference(): {
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
} {
  const preference = useParsedStoredString(
    SETTINGS_KEYS.theme,
    parseThemePreference,
  )
  // setThemePreference is a stable module-level function (no closure over render
  // state), so it is referentially stable across renders without useCallback.
  return { preference, setPreference: setThemePreference }
}

export function useLanguagePreference(): {
  preference: LanguagePreference
  setPreference: (preference: LanguagePreference) => void
} {
  const preference = useParsedStoredString(
    SETTINGS_KEYS.language,
    parseLanguagePreference,
  )
  const setPreference = useCallback((next: LanguagePreference) => {
    setLanguagePreference(next)
    // Switch the live language: changeLanguage re-renders every t() consumer.
    // resolveLanguage maps "system" → device detection, "fr"/"en" → itself.
    void i18n.changeLanguage(resolveLanguage(next))
  }, [])
  return { preference, setPreference }
}

export function useTimezonePreference(): {
  preference: TimezonePreference
  setPreference: (preference: TimezonePreference) => void
} {
  const preference = useParsedStoredString(
    SETTINGS_KEYS.timezone,
    parseTimezonePreference,
  )
  // setTimezonePreference is a stable module-level function (see the theme hook).
  return { preference, setPreference: setTimezonePreference }
}

// The reactive effective display zone: re-renders on a preference change (the
// reactive parsed read) and, under "system", on a device-zone change
// (useCalendars re-renders and feeds the fresh device zone into the resolver).
export function useDisplayZone(): string {
  const preference = useParsedStoredString(
    SETTINGS_KEYS.timezone,
    parseTimezonePreference,
  )
  const deviceZone = useCalendars()[0]?.timeZone ?? null
  return resolveTimezone(preference, deviceZone)
}

export function useTimezonePreferenceRead(): TimezonePreferenceRead {
  return useParsedStoredString(
    SETTINGS_KEYS.timezone,
    classifyTimezonePreference,
  )
}

export function useLastManualTimezoneRead(): TimezonePreferenceRead {
  return useParsedStoredString(
    SETTINGS_KEYS.lastManualTimezone,
    classifyTimezonePreference,
  )
}

export function useShowWeekendsPreference(): {
  showWeekends: boolean
  setShowWeekends: (showWeekends: boolean) => void
} {
  return {
    showWeekends: useStoredBoolean(SETTINGS_KEYS.showWeekends) ?? true,
    setShowWeekends,
  }
}

export function useStartupTabPreference(): {
  startupTab: StartupTab
  setStartupTab: (tab: StartupTab) => void
} {
  return {
    startupTab: useParsedStoredString(
      SETTINGS_KEYS.startupTab,
      parseStartupTab,
    ),
    setStartupTab,
  }
}

const setCompactCalendarView = (view: CalendarView): void =>
  setCalendarView(view, "compact")
const setRegularCalendarView = (view: CalendarView): void =>
  setCalendarView(view, "regular")

const setCompactCalendarZoom = (pixelsPerHour: number): void =>
  setCalendarZoomPixelsPerHour(pixelsPerHour, "compact")
const setRegularCalendarZoom = (pixelsPerHour: number): void =>
  setCalendarZoomPixelsPerHour(pixelsPerHour, "regular")

export function useCalendarViewPreference(
  bucket: CalendarPreferenceBucket = "compact",
): {
  view: CalendarView
  setView: (view: CalendarView) => void
} {
  const isRegular = bucket === "regular"
  return {
    view: useParsedStoredString(
      isRegular
        ? SETTINGS_KEYS.calendarViewRegular
        : SETTINGS_KEYS.calendarView,
      isRegular ? parseRegularCalendarView : parseCalendarView,
    ),
    setView: isRegular ? setRegularCalendarView : setCompactCalendarView,
  }
}

export function useCalendarZoomPreference(
  bucket: CalendarPreferenceBucket = "compact",
): {
  pixelsPerHour: number
  setPixelsPerHour: (pixelsPerHour: number) => void
} {
  const isRegular = bucket === "regular"
  return {
    pixelsPerHour: parseCalendarZoomPixelsPerHour(
      useStoredNumber(
        isRegular
          ? SETTINGS_KEYS.calendarZoomPixelsPerHourRegular
          : SETTINGS_KEYS.calendarZoomPixelsPerHour,
      ),
    ),
    setPixelsPerHour: isRegular
      ? setRegularCalendarZoom
      : setCompactCalendarZoom,
  }
}
