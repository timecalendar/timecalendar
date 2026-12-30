import type {
  ExamOverridesInput,
  ExamResolutionSource,
} from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import {
  addDaysInZone,
  type CalendarEvent,
  type CalendarVisibilityFilter,
  dayKey,
  dayKeyToDate,
  decodePersonalEventRows,
  epochDayOfKey,
  isShownByUser,
  shiftDayKey,
  startOfDayInZone,
  utcDayKey,
} from "@/features/calendar/data"
import type { LostExam } from "@/features/class-marks/data"
import type { ChecklistItem, Task } from "@/features/event-checklists/data"
import {
  canHoldDate,
  nextDates,
  type PersonalEventRow,
  type StoredEvents,
} from "@/features/personal-events/data"

import { resolveExamEvent } from "./exam-detection"

// The pure half of the Tasks hub: join checklist items to their owning event,
// bucket the open ones by when that event happens, list the upcoming exams with
// a day countdown, and pick the classes a new task can attach to. Day logic runs
// on the DISPLAY zone's calendar (as Home does); all-day events keep their
// floating UTC day.

/** The school gives a type to its classes only, not to an event of the student. */
const NO_TYPED_EXAMS: ReadonlySet<string> = new Set()

/** A checklist item joined to the event that owns it. */
export interface HubTask {
  item: ChecklistItem
  owner: CalendarEvent
}

/** A task whose class or event is not in the timetable any more. */
export type TaskWithoutClass = Pick<Task, "item" | "savedClass">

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
  /** Every task without a class, ticked and blank ones too: no other screen has them. */
  withoutClass: TaskWithoutClass[]
  /** Those without a class included. */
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

/** The tasks of the classes and events of `owners`: those that are shown. */
export function joinTasks(
  items: readonly ChecklistItem[],
  owners: ReadonlyMap<string, CalendarEvent>,
): HubTask[] {
  return items.flatMap((item) => {
    const owner = owners.get(item.eventUid)
    // A blank row the user added and never filled is not a task yet.
    if (owner === undefined || item.content.trim().length === 0) return []
    return [{ item, owner }]
  })
}

/**
 * The tasks that no class or event of `present` owns. `present` holds the hidden ones
 * too: their tasks come back with them.
 */
export function selectTasksWithoutClass(
  tasks: readonly Task[],
  present: ReadonlySet<string>,
): TaskWithoutClass[] {
  return tasks.filter(
    ({ item, place }) => place === "notFound" || !present.has(item.eventUid),
  )
}

/** What is left to do first, then the oldest class first, then those with no date. */
function byStateThenDate(a: TaskWithoutClass, b: TaskWithoutClass): number {
  const byState = Number(a.item.isChecked) - Number(b.item.isChecked)
  if (byState !== 0) return byState
  const startOf = ({ savedClass }: TaskWithoutClass) => savedClass?.start ?? ""
  return (
    Number(startOf(a) === "") - Number(startOf(b) === "") ||
    startOf(a).localeCompare(startOf(b)) ||
    a.item.order - b.item.order ||
    a.item.uuid.localeCompare(b.item.uuid)
  )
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

interface BucketBounds {
  todayStart: Date
  todayKey: string
  weekEndKey: string
  tomorrowStartMs: number
  weekEndStartMs: number
}

function bucketBoundsFor(now: Date, zone: string): BucketBounds {
  const todayKey = dayKey(now, zone)
  const todayStart = dayKeyToDate(todayKey, zone)
  const weekEndKey = shiftDayKey(todayKey, 7)
  const tomorrowStartMs = dayKeyToDate(shiftDayKey(todayKey, 1), zone).getTime()
  const weekEndStartMs = dayKeyToDate(weekEndKey, zone).getTime()
  return {
    todayStart,
    todayKey,
    weekEndKey,
    tomorrowStartMs,
    weekEndStartMs,
  }
}

function bucketOfWithBounds(
  event: CalendarEvent,
  {
    todayStart,
    todayKey,
    weekEndKey,
    tomorrowStartMs,
    weekEndStartMs,
  }: BucketBounds,
): TaskBucketKey {
  // Overdue once the owning event finished before today began; an event still
  // running today (a multi-day one included) stays in Today.
  const ended =
    event.kind === "date-only"
      ? event.endDay <= todayKey
      : event.endsAt <= todayStart
  if (ended) return "overdue"
  if (event.allDay) {
    const key = utcDayKey(event.startsAt)
    if (key <= todayKey) return "today"
    return key < weekEndKey ? "thisWeek" : "later"
  }
  const startMs = event.startsAt.getTime()
  if (startMs < tomorrowStartMs) return "today"
  return startMs < weekEndStartMs ? "thisWeek" : "later"
}

export function bucketOf(
  event: CalendarEvent,
  now: Date,
  zone: string,
): TaskBucketKey {
  const todayStart = startOfDayInZone(now, zone)
  const todayKey = dayKey(now, zone)
  // Overdue once the owning event finished before today began; an event still
  // running today (a multi-day one included) stays in Today.
  const ended =
    event.kind === "date-only"
      ? event.endDay <= todayKey
      : event.endsAt <= todayStart
  if (ended) return "overdue"
  const key = startKey(event, zone)
  if (key <= todayKey) return "today"
  const weekEndKey = dayKey(addDaysInZone(todayStart, 7, zone), zone)
  return key < weekEndKey ? "thisWeek" : "later"
}

export function groupTasks(
  tasks: readonly HubTask[],
  now: Date,
  zone: string,
  withoutClass: readonly TaskWithoutClass[] = [],
): TaskGroups {
  const buckets = new Map<TaskBucketKey, HubTask[]>(
    TASK_BUCKET_ORDER.map((key) => [key, []]),
  )
  const completed: HubTask[] = []
  let bounds: BucketBounds | undefined
  for (const task of tasks) {
    if (task.item.isChecked) completed.push(task)
    else {
      bounds ??= bucketBoundsFor(now, zone)
      buckets.get(bucketOfWithBounds(task.owner, bounds))?.push(task)
    }
  }
  const open = TASK_BUCKET_ORDER.flatMap((key) => {
    const bucketTasks = (buckets.get(key) ?? []).sort(byOwnerThenOrder)
    return bucketTasks.length === 0 ? [] : [{ key, tasks: bucketTasks }]
  })
  return {
    open,
    completed: completed.sort((a, b) => byOwnerThenOrder(b, a)),
    withoutClass: [...withoutClass].sort(byStateThenDate),
    openCount: open.reduce(
      (sum, bucket) => sum + bucket.tasks.length,
      withoutClass.filter(({ item }) => !item.isChecked).length,
    ),
  }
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
  return event.kind === "date-only"
    ? event.endDay > dayKey(now, zone)
    : event.endsAt > now
}

export type Countdown =
  | { kind: "today" }
  | { kind: "tomorrow" }
  | { kind: "days"; days: number }

/** Whole calendar days from today to the event's start day ("J-3"). */
export function countdownFor(
  event: CalendarEvent,
  now: Date,
  zone: string,
): Countdown {
  const days = Math.max(
    0,
    epochDayOfKey(startKey(event, zone)) - epochDayOfKey(dayKey(now, zone)),
  )
  if (days === 0) return { kind: "today" }
  if (days === 1) return { kind: "tomorrow" }
  return { kind: "days", days }
}

/**
 * The events that the lists of exams read: an event that repeats is there once, at its
 * next date, and a changed date apart when only one of the two is an exam. They are the
 * same events, untouched, for a student without a series.
 */
export function onceForExams(
  events: readonly CalendarEvent[],
  stored: StoredEvents,
  { now, to }: { now: Date; to: Date },
  overrides?: ExamOverridesInput | undefined,
): readonly CalendarEvent[] {
  // What made it an exam does not count: a mark of the student, or a word of its title.
  const isExam = (row: PersonalEventRow): boolean => {
    const [event] = decodePersonalEventRows([row]).accepted
    return event
      ? resolveExamEvent(event, NO_TYPED_EXAMS, overrides).isExam
      : false
  }
  const rows = nextDates(
    stored,
    now,
    (changed, series) => isExam(changed) !== isExam(series),
  )
  if (rows === stored.rows) return events
  return [
    ...events.filter(({ identity }) => identity.source === "synced"),
    ...decodePersonalEventRows(rows).accepted.filter(
      ({ startsAt }) => startsAt < to,
    ),
  ]
}

export interface UpcomingExam {
  event: CalendarEvent
  countdown: Countdown
  source?: ExamResolutionSource | undefined
  autoDetected?: boolean | undefined
}

export const MAX_EXAMS = 12

/** All upcoming non-canceled exams (uncapped) so subject counts stay accurate. */
export function selectAllUpcomingExams(
  events: readonly CalendarEvent[],
  examTypeUids: ReadonlySet<string>,
  now: Date,
  zone: string,
  overrides?: ExamOverridesInput | undefined,
): UpcomingExam[] {
  return events
    .flatMap((event) => {
      if (event.canceled || !isNotFinished(event, now, zone)) return []
      const resolution = resolveExamEvent(event, examTypeUids, overrides)
      return resolution.isExam
        ? [
            {
              event,
              source: resolution.source,
              autoDetected: resolution.autoDetected,
            },
          ]
        : []
    })
    .sort((a, b) => a.event.startsAt.getTime() - b.event.startsAt.getTime())
    .map(({ event, source, autoDetected }) => ({
      event,
      countdown: countdownFor(event, now, zone),
      source,
      autoDetected,
    }))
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
  return events
    .flatMap((event) => {
      if (event.canceled || !isNotFinished(event, now, zone)) return []
      if (!canHoldDate(event)) return []
      const resolution = resolveExamEvent(event, examTypeUids, overrides)
      return resolution.autoDetected && !resolution.isExam
        ? [{ event, source: resolution.source }]
        : []
    })
    .sort((a, b) => a.event.startsAt.getTime() - b.event.startsAt.getTime())
    .slice(0, MAX_EXAMS)
    .map(({ event, source }) => ({
      event,
      countdown: countdownFor(event, now, zone),
      source,
    }))
}

/** The marked exams whose class is gone, until their date. The website has the same rule. */
export function selectExamsWithoutClass(
  lostExams: readonly LostExam[],
  now: Date,
): LostExam[] {
  return lostExams.filter(
    ({ savedClass: { start, end } }) =>
      Date.parse(end ?? start) > now.getTime(),
  )
}

/** Counts how many upcoming exams share each normalized feed title. */
export function countUpcomingExamSubjects(
  exams: readonly UpcomingExam[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>()
  for (const { event } of exams) {
    if (event.identity.source !== "synced") continue
    const key = normalizeSubjectKey(event.originalTitle ?? event.title)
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
    .filter(
      (event) =>
        !event.canceled &&
        canHoldDate(event) &&
        isNotFinished(event, now, zone),
    )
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
