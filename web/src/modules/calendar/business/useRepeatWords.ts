import { intlClock, readRepeat } from "@timecalendar/client-core/events"
import { useCallback } from "react"
import { useTranslation } from "react-i18next"
import { repeatText } from "./repeatWords"

export type RepeatWords = (repeat: unknown) => string | null

/** The words of a rule as an event holds it. Null when the event does not repeat. */
export function useRepeatWords(): RepeatWords {
  const { t, i18n } = useTranslation("calendar")
  const { language } = i18n
  return useCallback(
    (repeat) =>
      repeat ? repeatText(t, language, readRepeat(repeat, intlClock)) : null,
    [t, language],
  )
}
