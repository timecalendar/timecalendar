import { differenceInCalendarDays } from "date-fns"
import type { TFunction } from "i18next"
import { eventInterval } from "../../business/dateHelpers"
import { subjectKeyOfEvent } from "../../business/longTitles"
import type { WorkspaceEvent } from "../../types"

const DAY_MS = 24 * 60 * 60 * 1000
const UPCOMING_EXAM_WINDOW_MS = 30 * DAY_MS
const MAX_SIDEBAR_EXAMS = 5
const BINARY_SEARCH_THRESHOLD = 64

const compareStartAscii = (a: WorkspaceEvent, b: WorkspaceEvent) =>
  a.start < b.start ? -1 : a.start > b.start ? 1 : 0

const isUtcIso = (iso: string) => iso.length === 24 && iso.endsWith("Z")

const lowerBoundByStart = (
  events: readonly WorkspaceEvent[],
  targetIso: string,
): number => {
  let lo = 0
  let hi = events.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (events[mid]!.start < targetIso) lo = mid + 1
    else hi = mid
  }
  return lo
}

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
  const nowIso = now.toISOString()
  const horizonIso = new Date(horizonMs).toISOString()
  const active: WorkspaceEvent[] = []
  const hidden: WorkspaceEvent[] = []
  const counts = new Map<string, number>()

  let startIndex = 0
  let upperIso: string | null = null
  if (events.length > BINARY_SEARCH_THRESHOLD) {
    // Workspace events are sorted by start; binary-search [now - 1d, now + 30d]
    // (padded by 1 day on each side for local timezone all-day events).
    const first = events[0]!.start
    const mid = events[events.length >>> 1]!.start
    const last = events[events.length - 1]!.start
    if (first <= mid && mid <= last) {
      const lowerIso = new Date(nowMs - 2 * DAY_MS).toISOString()
      startIndex = lowerBoundByStart(events, lowerIso)
      upperIso = new Date(horizonMs + DAY_MS).toISOString()
    }
  }

  for (let i = startIndex; i < events.length; i++) {
    const event = events[i]!
    if (upperIso !== null && event.start > upperIso) break
    if (event.canceled) continue
    if (!event.allDay && isUtcIso(event.start) && isUtcIso(event.end)) {
      if (event.end <= nowIso || event.start > horizonIso) continue
    } else {
      const { start, end } = eventInterval(event)
      if (end.getTime() <= nowMs || start.getTime() > horizonMs) continue
    }
    const resolution = event.examResolution
    const isExam = resolution ? resolution.isExam : event.type === "exam"
    if (isExam) {
      active.push(event)
      const key = subjectKeyOfEvent(event)
      if (key && !event.personalId) counts.set(key, (counts.get(key) ?? 0) + 1)
    } else if (resolution?.autoDetected) {
      hidden.push(event)
    }
  }

  active.sort(compareStartAscii)
  hidden.sort(compareStartAscii)
  return {
    upcoming: active.slice(0, MAX_SIDEBAR_EXAMS),
    dismissed: hidden.slice(0, MAX_SIDEBAR_EXAMS),
    subjectCounts: counts,
  }
}
