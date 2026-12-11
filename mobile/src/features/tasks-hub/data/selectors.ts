import {
  addDaysInZone,
  type CalendarEvent,
  dayKey,
  startOfDayInZone,
  utcDayKey,
} from "@/features/calendar/data"
import type { ChecklistItem } from "@/features/event-checklists/data"

import { isExamEvent } from "./exam-detection"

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

export interface HiddenOwnerFilter {
  hiddenUids: ReadonlySet<string>
  hiddenNames: ReadonlySet<string>
  visibleCalendarIds: ReadonlySet<string>
}

/**
 * The calendar's own visibility rule: a synced event the user hid (by uid or
 * by title) or whose calendar is switched off owns no visible task. Personal
 * events are never hidden.
 */
export function isVisibleOwner(
  event: Pick<CalendarEvent, "identity" | "title" | "userCalendarId">,
  { hiddenUids, hiddenNames, visibleCalendarIds }: HiddenOwnerFilter,
): boolean {
  if (event.identity.source === "personal") return true
  if (hiddenUids.has(event.identity.uid)) return false
  if (event.title !== undefined && hiddenNames.has(event.title)) return false
  return (
    event.userCalendarId !== undefined &&
    visibleCalendarIds.has(event.userCalendarId)
  )
}

/** Items whose owner is not in `owners` (deleted or hidden) are dropped. */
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

function startKey(event: CalendarEvent, zone: string): string {
  return event.allDay ? utcDayKey(event.startsAt) : dayKey(event.startsAt, zone)
}

function byOwnerThenOrder(a: HubTask, b: HubTask): number {
  const byStart = a.owner.startsAt.getTime() - b.owner.startsAt.getTime()
  if (byStart !== 0) return byStart
  const byOwner = a.owner.id.localeCompare(b.owner.id)
  return byOwner !== 0 ? byOwner : a.item.order - b.item.order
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
): TaskGroups {
  const buckets = new Map<TaskBucketKey, HubTask[]>(
    TASK_BUCKET_ORDER.map((key) => [key, []]),
  )
  const completed: HubTask[] = []
  for (const task of tasks) {
    if (task.item.isChecked) completed.push(task)
    else buckets.get(bucketOf(task.owner, now, zone))?.push(task)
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

export type Countdown =
  | { kind: "today" }
  | { kind: "tomorrow" }
  | { kind: "days"; days: number }

const DAY_MS = 86_400_000

function keyToEpochDay(key: string): number {
  const [year, month, day] = key.split("-").map(Number)
  return Math.round(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / DAY_MS)
}

/** Whole calendar days from today to the event's start day ("J-3"). */
export function countdownFor(
  event: CalendarEvent,
  now: Date,
  zone: string,
): Countdown {
  const days = Math.max(
    0,
    keyToEpochDay(startKey(event, zone)) - keyToEpochDay(dayKey(now, zone)),
  )
  if (days === 0) return { kind: "today" }
  if (days === 1) return { kind: "tomorrow" }
  return { kind: "days", days }
}

export interface UpcomingExam {
  event: CalendarEvent
  countdown: Countdown
}

export const MAX_EXAMS = 12

/** Exams not yet over, soonest first, each with its countdown. */
export function selectUpcomingExams(
  events: readonly CalendarEvent[],
  examTypeUids: ReadonlySet<string>,
  now: Date,
  zone: string,
): UpcomingExam[] {
  return events
    .filter(
      (event) =>
        !event.canceled &&
        event.endsAt > now &&
        isExamEvent(event, examTypeUids),
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .slice(0, MAX_EXAMS)
    .map((event) => ({ event, countdown: countdownFor(event, now, zone) }))
}

export const MAX_PICKER_EVENTS = 40

/** The not-yet-finished events a quick-add task can attach to, soonest first. */
export function selectPickerEvents(
  events: readonly CalendarEvent[],
  now: Date,
): CalendarEvent[] {
  return events
    .filter((event) => !event.canceled && event.endsAt > now)
    .sort((a, b) => {
      const byStart = a.startsAt.getTime() - b.startsAt.getTime()
      return byStart === 0 ? a.id.localeCompare(b.id) : byStart
    })
    .slice(0, MAX_PICKER_EVENTS)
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
