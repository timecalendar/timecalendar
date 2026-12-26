import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"
import { useTranslation } from "react-i18next"

import {
  effectiveCalendarName,
  findWorkingCalendar,
  type RefreshProblem,
  type RefreshProblems,
  type UserCalendar,
} from "@/features/calendar-sources/data"
import { resolveLocale } from "@/features/calendar/data/format"
import { useDisplayZone } from "@/features/settings/prefs"

/** "8 December", and its year when it is not this one. */
function useFormatSince() {
  const { i18n } = useTranslation()
  const zone = useDisplayZone()
  const isFrench = resolveLocale(i18n.language) === "fr"
  return (instant: string) => {
    const year = (date: Date | string) => formatInTimeZone(date, zone, "yyyy")
    const pattern =
      year(instant) === year(new Date()) ? "d MMMM" : "d MMMM yyyy"
    const day = formatInTimeZone(instant, zone, pattern, {
      locale: isFrench ? fr : enUS,
    })
    return isFrench ? day.replace(/^1 /, "1er ") : day
  }
}

const kindOf = ({ state, isEmpty, needsNewLink }: RefreshProblem) => {
  if (state === "link_dead") return isEmpty ? "empty" : "linkDead"
  if (needsNewLink) return isEmpty ? "goneEmpty" : "gone"
  return isEmpty ? "silentEmpty" : "silent"
}

/** What the app says of a calendar that can no longer be refreshed. */
export function useStoppedCalendarTexts() {
  const { t } = useTranslation()
  const formatSince = useFormatSince()
  const nameOf = ({ name }: UserCalendar) =>
    effectiveCalendarName(name, t("userCalendars.namePlaceholder"))

  return (
    calendar: UserCalendar,
    calendars: readonly UserCalendar[],
    problems: RefreshProblems,
  ) => {
    const problem = problems.get(calendar.id)
    if (!problem || calendar.unavailableSince) return null
    const working = findWorkingCalendar(calendar, calendars, problems)
    const kind = working ? "old" : kindOf(problem)
    const values = {
      name: nameOf(calendar),
      other: working ? nameOf(working) : "",
      date: formatSince(problem.since),
    }
    return {
      title: t(`userCalendars.stopped.${kind}.title`),
      message: t(`userCalendars.stopped.${kind}.message`, values),
      /** One sentence, for a page that is about something else. */
      line: t(`userCalendars.stopped.${kind}.line`, values),
    }
  }
}
