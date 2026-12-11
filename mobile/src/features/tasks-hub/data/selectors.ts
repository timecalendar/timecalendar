import {
  addDaysInZone,
  type CalendarEvent,
  type CalendarVisibilityFilter,
  dayKey,
  epochDayOfKey,
  type ExamOverridesInput,
  type ExamResolutionSource,
  isShownByUser,
  normalizeExamSubjectKey,
  startOfDayInZone,
  utcDayKey,
} from "@/features/calendar/data"
import type { ChecklistItem } from "@/features/event-checklists/data"

import { resolveExamEvent } from "./exam-detection"

// The pure half of the Tasks hub: join checklist items to their owning event,
// bucket the open ones by when that event happens, list the upcoming exams with
// a day countdown, and pick the classes a new task can attach to. Day logic runs
// on the DISPLAY zone's calendar (as Home does); all-day events keep their
// floating UTC day.

/** A checklist item joined to the event that owns it. */
export interface HubTask {
  item: ChecklistItem
  owner: CalendarEvent
}

export type TaskBucketKey = "overdue" | "today" | "thisWeek" | "later"

export const TASK_BUCKET_ORDER: readonly TaskBucketKey[] = [
  "overdue",
  "today",
  "thisWeek",
  "later",
]

export interface TaskBucket {
  key: TaskBucketKey
  tasks: HubTask[]
}

export interface TaskGroups {
  /** Non-empty open buckets, in display order. */
  open: TaskBucket[]
  /** Ticked tasks, most recent owning event first. */
  completed: HubTask[]
  openCount: number
}

export type HiddenOwnerFilter = CalendarVisibilityFilter

/**
 * The calendar's own visibility rule (isShownByUser): a synced event the user
 * hid (by uid or by its feed title) or whose calendar is switched off owns no
 * visible task. Personal events are never hidden. A cancelled class keeps its
 * tasks: they are the student's, and dropping them would lose them silently.
 */
export function isVisibleOwner(
  event: Pick<CalendarEvent, "identity" | "title" | "userCalendarId">,
  filter: HiddenOwnerFilter,
): boolean {
  return isShownByUser(event, filter)
}

/** Items whose owner is not in `owners` (deleted or hidden) are dropped. */
export function joinTasks(
  items: readonly ChecklistItem[],
  owners: ReadonlyMap<string, CalendarEvent>,
): HubTask[] {
  return items.flatMap((item) => {
    const owner = owners.get(item.eventUid.trim())
    // A blank row the user added and never filled is not a task yet.
    if (owner === undefined || item.content.trim().length === 0) return []
    return [{ item, owner }]
  })
}

function startKey(event: CalendarEvent, zone: string): string {
  return event.allDay ? utcDayKey(event.startsAt) : dayKey(event.startsAt, zone)
}

function byOwnerThenOrder(a: HubTask, b: HubTask): number {
  const byStart = a.owner.startsAt.getTime() - b.owner.startsAt.getTime()
  if (byStart !== 0) return byStart
  const byOwner = a.owner.id.localeCompare(b.owner.id)
  return byOwner !== 0 ? byOwner : a.item.order - b.item.order
}

function bucketOfWithBounds(
  event: CalendarEvent,
  todayStart: Date,
  todayKey: string,
  weekEndKey: string,
  zone: string,
): TaskBucketKey {
  // Overdue once the owning event finished before today began; an event still
  // running today (a multi-day one included) stays in Today.
  const ended =
    event.kind === "date-only"
      ? event.endDay <= todayKey
      : event.endsAt <= todayStart
  if (ended) return "overdue"
  const key = startKey(event, zone)
  if (key <= todayKey) return "today"
  return key < weekEndKey ? "thisWeek" : "later"
}

export function bucketOf(
  event: CalendarEvent,
  now: Date,
  zone: string,
): TaskBucketKey {
  const todayStart = startOfDayInZone(now, zone)
  const todayKey = dayKey(now, zone)
  const weekEndKey = dayKey(addDaysInZone(todayStart, 7, zone), zone)
  return bucketOfWithBounds(event, todayStart, todayKey, weekEndKey, zone)
}

export function groupTasks(
  tasks: readonly HubTask[],
  now: Date,
  zone: string,
): TaskGroups {
  const buckets = new Map<TaskBucketKey, HubTask[]>(
    TASK_BUCKET_ORDER.map((key) => [key, []]),
  )
  const completed: HubTask[] = []
  const todayStart = startOfDayInZone(now, zone)
  const todayKey = dayKey(now, zone)
  const weekEndKey = dayKey(addDaysInZone(todayStart, 7, zone), zone)
  for (const task of tasks) {
    if (task.item.isChecked) completed.push(task)
    else {
      buckets
        .get(
          bucketOfWithBounds(
            task.owner,
            todayStart,
            todayKey,
            weekEndKey,
            zone,
          ),
        )
        ?.push(task)
    }
  }
  const open = TASK_BUCKET_ORDER.flatMap((key) => {
    const bucketTasks = (buckets.get(key) ?? []).sort(byOwnerThenOrder)
    return bucketTasks.length === 0 ? [] : [{ key, tasks: bucketTasks }]
  })
  return {
    open,
    completed: completed.sort((a, b) => byOwnerThenOrder(b, a)),
    openCount: open.reduce((sum, bucket) => sum + bucket.tasks.length, 0),
  }
}

function isNotFinishedOnDay(
  event: CalendarEvent,
  now: Date,
  todayKey: string,
): boolean {
  return event.kind === "date-only"
    ? event.endDay > todayKey
    : event.endsAt > now
}

/**
 * Whether the event is still running or ahead. An all-day event lasts through
 * its floating end day in the display zone, not until UTC midnight.
 */
export function isNotFinished(
  event: CalendarEvent,
  now: Date,
  zone: string,
): boolean {
  return isNotFinishedOnDay(event, now, dayKey(now, zone))
}

export type Countdown =
  | { kind: "today" }
  | { kind: "tomorrow" }
  | { kind: "days"; days: number }

function countdownFromEpochDay(
  event: CalendarEvent,
  todayEpochDay: number,
  zone: string,
): Countdown {
  const days = Math.max(0, epochDayOfKey(startKey(event, zone)) - todayEpochDay)
  if (days === 0) return { kind: "today" }
  if (days === 1) return { kind: "tomorrow" }
  return { kind: "days", days }
}

/** Whole calendar days from today to the event's start day ("J-3"). */
export function countdownFor(
  event: CalendarEvent,
  now: Date,
  zone: string,
): Countdown {
  return countdownFromEpochDay(event, epochDayOfKey(dayKey(now, zone)), zone)
}

export interface UpcomingExam {
  event: CalendarEvent
  countdown: Countdown
  source?: ExamResolutionSource | undefined
  autoDetected?: boolean | undefined
}

export const MAX_EXAMS = 12

/**
 * Partitions upcoming non-canceled exams into active (uncapped) and dismissed
 * (capped) in a single pass so exam keyword/override resolution runs once per
 * event instead of twice.
 */
export function partitionUpcomingExams(
  events: readonly CalendarEvent[],
  examTypeUids: ReadonlySet<string>,
  now: Date,
  zone: string,
  overrides?: ExamOverridesInput | undefined,
): { active: UpcomingExam[]; dismissed: UpcomingExam[] } {
  const todayKey = dayKey(now, zone)
  const todayEpochDay = epochDayOfKey(todayKey)
  const activeRaw: {
    event: CalendarEvent
    source: ExamResolutionSource
    autoDetected: boolean
  }[] = []
  const dismissedRaw: {
    event: CalendarEvent
    source: ExamResolutionSource
  }[] = []
  for (const event of events) {
    if (event.canceled || !isNotFinishedOnDay(event, now, todayKey)) continue
    const resolution = resolveExamEvent(event, examTypeUids, overrides)
    if (resolution.isExam) {
      activeRaw.push({
        event,
        source: resolution.source,
        autoDetected: resolution.autoDetected,
      })
    } else if (overrides !== undefined && resolution.autoDetected) {
      dismissedRaw.push({ event, source: resolution.source })
    }
  }
  activeRaw.sort(
    (a, b) => a.event.startsAt.getTime() - b.event.startsAt.getTime(),
  )
  dismissedRaw.sort(
    (a, b) => a.event.startsAt.getTime() - b.event.startsAt.getTime(),
  )
  return {
    active: activeRaw.map(({ event, source, autoDetected }) => ({
      event,
      countdown: countdownFromEpochDay(event, todayEpochDay, zone),
      source,
      autoDetected,
    })),
    dismissed: dismissedRaw.slice(0, MAX_EXAMS).map(({ event, source }) => ({
      event,
      countdown: countdownFromEpochDay(event, todayEpochDay, zone),
      source,
    })),
  }
}

/** All upcoming non-canceled exams (uncapped) so subject counts stay accurate. */
export function selectAllUpcomingExams(
  events: readonly CalendarEvent[],
  examTypeUids: ReadonlySet<string>,
  now: Date,
  zone: string,
  overrides?: ExamOverridesInput | undefined,
): UpcomingExam[] {
  return partitionUpcomingExams(events, examTypeUids, now, zone, overrides)
    .active
}

/** Exams not yet over, soonest first, each with its countdown. */
export function selectUpcomingExams(
  events: readonly CalendarEvent[],
  examTypeUids: ReadonlySet<string>,
  now: Date,
  zone: string,
  overrides?: ExamOverridesInput | undefined,
): UpcomingExam[] {
  return selectAllUpcomingExams(
    events,
    examTypeUids,
    now,
    zone,
    overrides,
  ).slice(0, MAX_EXAMS)
}

/**
 * Upcoming auto-detected exams that the student dismissed (by occurrence or by
 * subject), soonest first — backs the quiet "Ignored exams" recovery drawer.
 */
export function selectDismissedUpcomingExams(
  events: readonly CalendarEvent[],
  examTypeUids: ReadonlySet<string>,
  now: Date,
  zone: string,
  overrides?: ExamOverridesInput | undefined,
): UpcomingExam[] {
  if (overrides === undefined) return []
  return partitionUpcomingExams(events, examTypeUids, now, zone, overrides)
    .dismissed
}

/** Counts how many upcoming exams share each normalized feed title. */
export function countUpcomingExamSubjects(
  exams: readonly UpcomingExam[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>()
  for (const { event } of exams) {
    if (event.identity.source !== "synced") continue
    const key = normalizeExamSubjectKey(event.originalTitle ?? event.title)
    if (key.length === 0) continue
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

// About three weeks of a full timetable inside the 30-day window, so a task
// can attach to a class several weeks out.
export const MAX_PICKER_EVENTS = 80

/**
 * The not-yet-finished events a quick-add task can attach to, soonest first.
 * A `pinnedUid` (the event the sheet was opened for) is kept even past the cap.
 */
export function selectPickerEvents(
  events: readonly CalendarEvent[],
  now: Date,
  zone: string,
  pinnedUid?: string,
): CalendarEvent[] {
  const sorted = events
    .filter((event) => !event.canceled && isNotFinished(event, now, zone))
    .sort((a, b) => {
      const byStart = a.startsAt.getTime() - b.startsAt.getTime()
      return byStart === 0 ? a.id.localeCompare(b.id) : byStart
    })
  const capped = sorted.slice(0, MAX_PICKER_EVENTS)
  const pinned =
    pinnedUid === undefined
      ? undefined
      : sorted.find((event) => event.id === pinnedUid)
  return pinned === undefined || capped.includes(pinned)
    ? capped
    : [...capped, pinned]
}

export interface TasksSummary {
  overdue: number
  today: number
  open: number
  nextExam: UpcomingExam | undefined
}

export function summarizeTasks(
  groups: TaskGroups,
  exams: readonly UpcomingExam[],
): TasksSummary {
  const count = (key: TaskBucketKey) =>
    groups.open.find((bucket) => bucket.key === key)?.tasks.length ?? 0
  return {
    overdue: count("overdue"),
    today: count("today"),
    open: groups.openCount,
    nextExam: exams[0],
  }
}
