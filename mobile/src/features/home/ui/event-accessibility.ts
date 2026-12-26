import type { TFunction } from "i18next"

import {
  type CalendarEvent,
  displayEventTitle,
  eventStateLabel,
} from "@/features/calendar/data"
import type { ChecklistProgress } from "@/features/event-checklists"

export function homeEventOpenLabel(
  t: TFunction,
  event: Pick<CalendarEvent, "location" | "title" | "series">,
  time: string,
  progress: ChecklistProgress | undefined,
): string {
  const values = {
    title: displayEventTitle(event.title, t("calendar.event.noTitle")),
    time,
    location: event.location ?? "",
  }
  const progressLabel = eventStateLabel(t, progress, event.series !== undefined)

  return progressLabel === undefined
    ? t("home.event.openLabel", values)
    : t("home.event.openLabelWithProgress", {
        ...values,
        progress: progressLabel,
      })
}
