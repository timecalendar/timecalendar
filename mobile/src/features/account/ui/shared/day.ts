import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"
import { useTranslation } from "react-i18next"

import { resolveLocale } from "@/features/calendar/data/format"
import { useDisplayZone } from "@/features/settings/prefs"

/** "12 March", where the student reads the calendar. */
export function useFormatDay(): (instant: string) => string {
  const { i18n } = useTranslation()
  const zone = useDisplayZone()
  const locale = resolveLocale(i18n.language) === "fr" ? fr : enUS
  return (instant) => formatInTimeZone(instant, zone, "d MMMM", { locale })
}
