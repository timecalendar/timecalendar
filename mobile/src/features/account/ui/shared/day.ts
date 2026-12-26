import { useTranslation } from "react-i18next"

import { formatDayAs, resolveLocale } from "@/features/calendar/data/format"
import { useDisplayZone } from "@/features/settings/prefs"

/** "12 March", where the student reads the calendar. */
export function useFormatDay(): (instant: string) => string {
  const { i18n } = useTranslation()
  const zone = useDisplayZone()
  const locale = resolveLocale(i18n.language)
  return (instant) => formatDayAs(instant, "d MMMM", locale, zone)
}
