import { differenceInCalendarDays } from "date-fns"
import type { TFunction } from "i18next"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { eventInterval } from "../../business/dateHelpers"
import type { WorkspaceEvent } from "../../types"

const UPCOMING_EXAM_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
const MAX_SIDEBAR_EXAMS = 5

export const subjectKeyOf = (event: WorkspaceEvent) =>
  normalizeSubjectKey(event.originalTitle ?? event.title)

/** "Auj.", "Dem." or `J-<days>` until `start`. */
export function countdownLabel(
  start: Date,
  now: Date,
  t: TFunction<"calendar">,
): string {
  const days = Math.max(0, differenceInCalendarDays(start, now))
  if (days === 0) return t("exams.today")
  if (days === 1) return t("exams.tomorrow")
  return t("exams.inDays", { days })
}

export type UpcomingExams = {
  /** The next exams within 30 days. */
  upcoming: WorkspaceEvent[]
  /** Auto-detected exams the student dismissed, within the same window. */
  dismissed: WorkspaceEvent[]
  /** Upcoming exams per subject key. */
  subjectCounts: Map<string, number>
}

/** The sidebar's exams: upcoming ones and dismissed auto-detections. */
export function collectUpcomingExams(
  events: readonly WorkspaceEvent[],
  now: Date,
): UpcomingExams {
  const nowMs = now.getTime()
  const horizonMs = nowMs + UPCOMING_EXAM_WINDOW_MS
  const active: WorkspaceEvent[] = []
  const hidden: WorkspaceEvent[] = []
  const counts = new Map<string, number>()

  for (const event of events) {
    if (event.canceled) continue
    const { start, end } = eventInterval(event)
    if (end.getTime() <= nowMs || start.getTime() > horizonMs) continue
    const resolution = event.examResolution
    const isExam = resolution ? resolution.isExam : event.type === "exam"
    if (isExam) {
      active.push(event)
      const key = subjectKeyOf(event)
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
    } else if (resolution?.autoDetected) {
      hidden.push(event)
    }
  }

  active.sort((a, b) => a.start.localeCompare(b.start))
  hidden.sort((a, b) => a.start.localeCompare(b.start))
  return {
    upcoming: active.slice(0, MAX_SIDEBAR_EXAMS),
    dismissed: hidden.slice(0, MAX_SIDEBAR_EXAMS),
    subjectCounts: counts,
  }
}
