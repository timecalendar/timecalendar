import { toExamOverridesLookup } from "@timecalendar/client-core/exams"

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
  useExamOverrides,
} from "@/features/calendar/data"
import {
  add as addChecklistItem,
  type ChecklistItem,
  findByEvent,
  remove as removeChecklistItem,
  rowToChecklistItem,
  setChecked as setChecklistItemChecked,
} from "@/features/event-checklists/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import {
  useSubjectOverrideSnapshot,
  withSubjectOverrides,
} from "@/features/subject-customization/data"
import { useRecordedAction } from "@/hooks/use-recorded-action"

import {
  countUpcomingExamSubjects,
  groupTasks,
  isVisibleOwner,
  joinTasks,
  MAX_EXAMS,
  selectAllUpcomingExams,
  selectDismissedUpcomingExams,
  selectPickerEvents,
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

// The characters JS `String.prototype.trim` strips that a legacy uid could
// carry; SQLite's one-argument trim() strips only spaces.
const UID_PADDING = " \t\n\r"

/**
 * The personal events owning `ownerUids`, matched on the TRIMMED uid: a legacy
 * row stored whitespace-padded ("  pers-1  ", before uids were trimmed on
 * write) still owns the tasks keyed to "pers-1", as useEventDetails resolves
 * it (the decoder trims the event id too).
 */
export function selectOwnerPersonalEvents(ownerUids: readonly string[]) {
  return db
    .select()
    .from(personalEvents)
    .where(
      ownerUids.length === 0
        ? sql`0`
        : inArray(sql`trim(${personalEvents.uid}, ${UID_PADDING})`, [
            ...ownerUids,
          ]),
    )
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
  // The React Compiler memoizes these derivations; no manual useMemo.
  const checklist = items.data.map(rowToChecklistItem)
  // rowToChecklistItem trims a legacy padded owner uid.
  const ownerUids = [...new Set(checklist.map((item) => item.eventUid))].sort()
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
  const personal = useLiveQuery(selectOwnerPersonalEvents(ownerUids), [key])
  const { uidHiddenEvents, namedHiddenEvents } = useHiddenEvents()
  const calendars = useUserCalendarsSnapshot()
  const subjects = useSubjectOverrideSnapshot()

  const visibleCalendarIds = new Set<string>()
  for (const calendar of calendars.calendars) {
    if (calendar.visible) visibleCalendarIds.add(calendar.id)
  }
  const filter = {
    hiddenUids: new Set(uidHiddenEvents),
    hiddenNames: new Set(namedHiddenEvents),
    visibleCalendarIds,
  }
  // Hide-by-name matches the feed title, so the filter runs first; the owner
  // rows then take the student's custom title and color like every other
  // surface (and keep the feed title for exam detection).
  const visible = [
    ...decodeSyncedEventRows(synced.data).accepted,
    ...decodePersonalEventRows(personal.data).accepted,
  ].filter((event) => isVisibleOwner(event, filter))
  const owners = new Map<string, CalendarEvent>()
  for (const event of withSubjectOverrides(visible, subjects.map)) {
    owners.set(event.identity.uid, event)
  }

  // The owner reads re-run whenever the uid set changes: until both have
  // answered (or failed — an error degrades to "no owner" instead of an
  // endless spinner) every task would join to nothing and read as orphaned.
  const settled = (query: { updatedAt: unknown; error: unknown }) =>
    query.updatedAt !== undefined || query.error !== undefined
  const ownersReady =
    ownerUids.length === 0 || (settled(synced) && settled(personal))

  return {
    ready: settled(items) && calendars.ready && subjects.ready && ownersReady,
    tasks: joinTasks(checklist, owners),
  }
}

export interface TasksHub {
  ready: boolean
  now: Date
  zone: string
  groups: TaskGroups
  exams: UpcomingExam[]
  /** Upcoming auto-detected exams the student dismissed (recovery drawer). */
  dismissedExams?: UpcomingExam[] | undefined
  /** Count of upcoming exams per normalized feed title (scope chooser). */
  examSubjectCounts?: ReadonlyMap<string, number> | undefined
  /** Upcoming events a new task can attach to. */
  pickerEvents: CalendarEvent[]
  summary: TasksSummary
}

export interface TasksHubOptions {
  /** An event the class picker keeps even past its cap (quick-add preselect). */
  pinnedEventUid?: string | undefined
}

/** The whole hub: grouped tasks, upcoming exams and the class picker. */
export function useTasksHub({
  pinnedEventUid,
}: TasksHubOptions = {}): TasksHub {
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
  const examTypeUids = new Set(examRows.data.map((row) => row.uid))
  const examOverrides = toExamOverridesLookup(useExamOverrides())

  const groups = groupTasks(owned.tasks, now, zone)
  const allUpcomingExams = selectAllUpcomingExams(
    upcoming.events,
    examTypeUids,
    now,
    zone,
    examOverrides,
  )
  const exams = allUpcomingExams.slice(0, MAX_EXAMS)
  const dismissedExams = selectDismissedUpcomingExams(
    upcoming.events,
    examTypeUids,
    now,
    zone,
    examOverrides,
  )
  const examSubjectCounts = countUpcomingExamSubjects(allUpcomingExams)
  const pickerEvents = selectPickerEvents(
    upcoming.events,
    now,
    zone,
    pinnedEventUid,
  )
  const summary = summarizeTasks(groups, exams)

  return {
    ready: owned.ready && upcoming.ready,
    now,
    zone,
    groups,
    exams,
    dismissedExams,
    examSubjectCounts,
    pickerEvents,
    summary,
  }
}

export interface TaskActions {
  /** Tick or untick a task; `true` when the write persisted. */
  setChecked: (uuid: string, isChecked: boolean) => Promise<boolean>
  /** Append a task to an event's checklist; `true` when it persisted. */
  addTask: (eventUid: string, content: string) => Promise<boolean>
  /** Delete a task (a hard delete); `true` when it persisted. */
  removeTask: (uuid: string) => Promise<boolean>
  /**
   * Put a deleted task back exactly as it was (same uuid, order and dates),
   * the Undo of `removeTask`; `true` when it persisted.
   */
  restoreTask: (item: ChecklistItem) => Promise<boolean>
  /** True after a write threw — the screen shows an accessible notice. */
  failed: boolean
}

// The hub's writes go through the event-checklists repository (the one owner of
// checklist_items writes); a throw is recorded under "tasks-hub/<action>".
export function useTaskActions(): TaskActions {
  const { run, failed } = useRecordedAction("tasks-hub")

  const setChecked = (uuid: string, isChecked: boolean) =>
    run("setChecked", () => setChecklistItemChecked(uuid, isChecked))

  const addTask = (eventUid: string, content: string) =>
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
    })

  // The hub deletes one task at a time and offers Undo, so the remaining items
  // keep their `order` (a gap is harmless: the event checklist sorts by it, and
  // the restored item slots back into its own place).
  const removeTask = (uuid: string) =>
    run("remove", () => removeChecklistItem(uuid))

  const restoreTask = (item: ChecklistItem) =>
    run("restore", () => addChecklistItem(item))

  return { setChecked, addTask, removeTask, restoreTask, failed }
}
