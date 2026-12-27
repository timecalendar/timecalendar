import type { Contents } from "@timecalendar/client-core/sync"
import type { TFunction } from "i18next"

import { effectiveCalendarName } from "@/features/calendar-sources/data"

/** The calendars on a line, and under them "14 personal events, 22 tasks". */
export function getContentsText(contents: Contents, t: TFunction): string {
  const { calendars, personalEvents, tasks, subjects, classMarks } = contents
  const counts = [
    personalEvents > 0 &&
      t("account.joining.personalEvents", { count: personalEvents }),
    tasks > 0 && t("account.joining.tasks", { count: tasks }),
  ].filter((text) => text !== false)
  // Without them, the student would not see what the question is about.
  if (counts.length === 0) {
    if (subjects > 0)
      counts.push(t("account.joining.subjects", { count: subjects }))
    if (classMarks > 0)
      counts.push(t("account.joining.classMarks", { count: classMarks }))
  }
  const names = calendars.map((name) =>
    effectiveCalendarName(name, t("userCalendars.namePlaceholder")),
  )
  return [names.join(", "), counts.join(", ")]
    .filter((text) => text !== "")
    .join("\n")
}
