import { useCallback, useMemo } from "react"

import {
  and,
  calendarEvents,
  checklistItems,
  db,
  eq,
  gt,
  inArray,
  newId,
  personalEvents,
  sql,
  useLiveQuery,
} from "@/db"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  addDaysInZone,
  type CalendarEvent,
  dayKey,
  decodePersonalEventRows,
  decodeSyncedEventRows,
  startOfDayInZone,
  useCalendarClock,
  useCalendarEventsSnapshot,
} from "@/features/calendar/data"
import {
  add as addChecklistItem,
  findByEvent,
  rowToChecklistItem,
  setChecked as setChecklistItemChecked,
} from "@/features/event-checklists/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useRecordedAction } from "@/hooks/use-recorded-action"

import {
  groupTasks,
  isVisibleOwner,
  joinTasks,
  selectPickerEvents,
  selectUpcomingExams,
  summarizeTasks,
  type TaskGroups,
  type TasksSummary,
  type UpcomingExam,
} from "./selectors"

// How far ahead the exam strip and the quick-add class picker look.
export const UPCOMING_WINDOW_DAYS = 30

function ownerUidKey(uids: readonly string[]): string {
  return uids.join("\u0000")
}

// Every checklist item plus its owning event, read reactively. Items attach to
// EITHER table by uid (a soft reference), so both are read by the uid set; the
// expo-sqlite build's bound-variable cap (32766) is far above a realistic count
// of events that carry a checklist.
function useOwnedTasks(): {
  ready: boolean
  tasks: ReturnType<typeof joinTasks>
} {
  const items = useLiveQuery(db.select().from(checklistItems))
  const checklist = useMemo(
    () => items.data.map(rowToChecklistItem),
    [items.data],
  )
  const ownerUids = useMemo(
    () => [...new Set(checklist.map((item) => item.eventUid))].sort(),
    [checklist],
  )
  const key = ownerUidKey(ownerUids)
  const synced = useLiveQuery(
    db
      .select()
      .from(calendarEvents)
      .where(
        ownerUids.length === 0
          ? sql`0`
          : inArray(calendarEvents.uid, ownerUids),
      ),
    [key],
  )
  const personal = useLiveQuery(
    db
      .select()
      .from(personalEvents)
      .where(
        ownerUids.length === 0
          ? sql`0`
          : inArray(personalEvents.uid, ownerUids),
      ),
    [key],
  )
  const { uidHiddenEvents, namedHiddenEvents } = useHiddenEvents()
  const calendars = useUserCalendarsSnapshot()

  const owners = useMemo(() => {
    const filter = {
      hiddenUids: new Set(uidHiddenEvents),
      hiddenNames: new Set(namedHiddenEvents),
      visibleCalendarIds: new Set(
        calendars.calendars
          .filter((calendar) => calendar.visible)
          .map((calendar) => calendar.id),
      ),
    }
    const map = new Map<string, CalendarEvent>()
    for (const event of [
      ...decodeSyncedEventRows(synced.data).accepted,
      ...decodePersonalEventRows(personal.data).accepted,
    ]) {
      if (isVisibleOwner(event, filter)) map.set(event.identity.uid, event)
    }
    return map
  }, [
    synced.data,
    personal.data,
    uidHiddenEvents,
    namedHiddenEvents,
    calendars.calendars,
  ])

  const tasks = useMemo(() => joinTasks(checklist, owners), [checklist, owners])
  return {
    ready: items.updatedAt !== undefined && calendars.ready,
    tasks,
  }
}

export interface TasksHub {
  ready: boolean
  now: Date
  zone: string
  groups: TaskGroups
  exams: UpcomingExam[]
  /** Upcoming events a new task can attach to. */
  pickerEvents: CalendarEvent[]
  summary: TasksSummary
}

/** The whole hub: grouped tasks, upcoming exams and the class picker. */
export function useTasksHub(): TasksHub {
  const now = useCalendarClock()
  const zone = useDisplayZone()
  const owned = useOwnedTasks()

  const from = startOfDayInZone(now, zone)
  const to = addDaysInZone(from, UPCOMING_WINDOW_DAYS, zone)
  const upcoming = useCalendarEventsSnapshot({
    from,
    to,
    civilFromDay: dayKey(from, zone),
    civilToDay: dayKey(to, zone),
  })
  const fromIso = from.toISOString()
  // The server's own `exam` type lives on the row, not the rendering domain.
  const examRows = useLiveQuery(
    db
      .select({ uid: calendarEvents.uid })
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.type, "exam"),
          gt(calendarEvents.endsAt, fromIso),
        ),
      ),
    [fromIso],
  )
  const examTypeUids = useMemo(
    () => new Set(examRows.data.map((row) => row.uid)),
    [examRows.data],
  )

  const groups = useMemo(
    () => groupTasks(owned.tasks, now, zone),
    [owned.tasks, now, zone],
  )
  const exams = useMemo(
    () => selectUpcomingExams(upcoming.events, examTypeUids, now, zone),
    [upcoming.events, examTypeUids, now, zone],
  )
  const pickerEvents = useMemo(
    () => selectPickerEvents(upcoming.events, now),
    [upcoming.events, now],
  )
  const summary = useMemo(() => summarizeTasks(groups, exams), [groups, exams])

  return {
    ready: owned.ready && upcoming.ready,
    now,
    zone,
    groups,
    exams,
    pickerEvents,
    summary,
  }
}

export interface TaskActions {
  /** Tick or untick a task; `true` when the write persisted. */
  setChecked: (uuid: string, isChecked: boolean) => Promise<boolean>
  /** Append a task to an event's checklist; `true` when it persisted. */
  addTask: (eventUid: string, content: string) => Promise<boolean>
  /** True after a write threw — the screen shows an accessible notice. */
  failed: boolean
}

// The hub's writes go through the event-checklists repository (the one owner of
// checklist_items writes); a throw is recorded under "tasks-hub/<action>".
export function useTaskActions(): TaskActions {
  const { run, failed } = useRecordedAction("tasks-hub")

  const setChecked = useCallback(
    (uuid: string, isChecked: boolean) =>
      run("setChecked", () => setChecklistItemChecked(uuid, isChecked)),
    [run],
  )

  const addTask = useCallback(
    (eventUid: string, content: string) =>
      run("add", async () => {
        const existing = await findByEvent(eventUid)
        const now = new Date()
        await addChecklistItem({
          uuid: newId(),
          eventUid,
          content: content.trim(),
          isChecked: false,
          // 1-based, appended after the event's current items.
          order: existing.length + 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: undefined,
        })
      }),
    [run],
  )

  return { setChecked, addTask, failed }
}
