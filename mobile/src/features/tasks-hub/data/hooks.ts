import { toExamOverridesLookup } from "@timecalendar/client-core/exams"
import { cleanTaskText } from "@timecalendar/client-core/tasks"

import { and, calendarEvents, db, eq, gt, useLiveQuery } from "@/db"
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
import { type LostExam, useMarkBook } from "@/features/class-marks/data"
import {
  addTask as addTaskToEvent,
  attachTask,
  type ChecklistItem,
  refuseMissingClass,
  removeTask as deleteTask,
  setTaskDone,
  setTaskText,
  type TaskTarget,
  type TaskUndo,
  undoTaskEdit,
  useTasks,
} from "@/features/event-checklists/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import { EventChangedError } from "@/features/personal-events/data"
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
  onceForExams,
  selectAllUpcomingExams,
  selectDismissedUpcomingExams,
  selectExamsWithoutClass,
  selectPickerEvents,
  selectTasksWithoutClass,
  summarizeTasks,
  type TaskGroups,
  type TasksSummary,
  type TaskWithoutClass,
  type UpcomingExam,
} from "./selectors"

// How far ahead the exam strip and the quick-add class picker look.
export const UPCOMING_WINDOW_DAYS = 30

// Every task with the class or event it is on today. Both come from one read, so a
// refresh never shows a task without its class for a moment.
function useOwnedTasks(): {
  ready: boolean
  tasks: ReturnType<typeof joinTasks>
  withoutClass: TaskWithoutClass[]
} {
  const book = useTasks()
  const { uidHiddenEvents, namedHiddenEvents } = useHiddenEvents()
  const calendars = useUserCalendarsSnapshot()
  const subjects = useSubjectOverrideSnapshot()

  // The React Compiler memoizes these derivations; no manual useMemo.
  const calendarIds = new Set<string>()
  const visibleCalendarIds = new Set<string>()
  for (const calendar of calendars.calendars) {
    calendarIds.add(calendar.id)
    if (calendar.visible) visibleCalendarIds.add(calendar.id)
  }
  const filter = {
    hiddenUids: new Set(uidHiddenEvents),
    hiddenNames: new Set(namedHiddenEvents),
    visibleCalendarIds,
  }
  // The classes come last: like everywhere else, one wins over an event with its id.
  // A class of a calendar that is not in the list any more cannot be shown again.
  const present = [
    ...decodePersonalEventRows(book.eventRows).accepted,
    ...decodeSyncedEventRows(book.classRows).accepted.filter(
      ({ userCalendarId }) =>
        userCalendarId !== undefined && calendarIds.has(userCalendarId),
    ),
  ]
  // Hide-by-name matches the feed title, so the filter runs first; the owner
  // rows then take the student's custom title and color like every other
  // surface (and keep the feed title for exam detection).
  const visible = present.filter((event) => isVisibleOwner(event, filter))
  const owners = new Map<string, CalendarEvent>()
  for (const event of withSubjectOverrides(visible, subjects.map)) {
    owners.set(event.identity.uid, event)
  }

  return {
    ready: book.ready && calendars.ready && subjects.ready,
    tasks: joinTasks(
      [...book.byEvent.values()].flat().map(({ item }) => item),
      owners,
    ),
    withoutClass: selectTasksWithoutClass(
      book.tasks,
      new Set(present.map(({ identity }) => identity.uid)),
    ),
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
  const overrides = useExamOverrides()

  // After the last hook: the React Compiler keeps nothing that starts before a hook
  // and is used after it.
  const examTypeUids = new Set(examRows.data.map((row) => row.uid))
  const examOverrides = toExamOverridesLookup(overrides)
  const groups = groupTasks(owned.tasks, now, zone, owned.withoutClass)
  const examEvents = onceForExams(
    upcoming.events,
    upcoming.stored,
    { now, to },
    examOverrides,
  )
  const allUpcomingExams = selectAllUpcomingExams(
    examEvents,
    examTypeUids,
    now,
    zone,
    examOverrides,
  )
  const exams = allUpcomingExams.slice(0, MAX_EXAMS)
  const dismissedExams = selectDismissedUpcomingExams(
    examEvents,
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

/**
 * The marked exams whose class is gone. They are not in `useTasksHub`: Home and the next
 * exam read it, and only the page of the tasks shows these.
 */
export function useExamsWithoutClass(now: Date): LostExam[] {
  return selectExamsWithoutClass(useMarkBook().lostExams, now)
}

/** One task, on a class or not. */
export function useTask(uuid: string | undefined): ChecklistItem | undefined {
  return useTasks().tasks.find(({ item }) => item.uuid === uuid)?.item
}

/** What the student changed on a task that has no class. */
export interface TaskChange {
  content?: string | undefined
  /** The class or the date to put it on. */
  target?: TaskTarget | undefined
}

export interface TaskActions {
  /** Tick or untick a task; `true` when the write persisted. */
  setChecked: (uuid: string, isChecked: boolean) => Promise<boolean>
  /** Append a task to an event's checklist; `true` when it persisted. */
  addTask: (target: TaskTarget, content: string) => Promise<boolean>
  /** Change the text of a task, its class or both; what `undoEdit` needs. */
  changeTask: (
    uuid: string,
    change: TaskChange,
  ) => Promise<TaskUndo | undefined>
  /** Delete a task; what `undoEdit` needs, nothing when the write failed. */
  removeTask: (uuid: string) => Promise<TaskUndo | undefined>
  /** Take an edit back, whole; `true` when it persisted. */
  undoEdit: (undo: TaskUndo) => Promise<boolean>
  /** True after a write threw — the screen shows an accessible notice. */
  failed: boolean
  /** It threw because the date is not the one of the screen any more. */
  hasChanged: boolean
}

// The hub's writes go through the event-checklists repository (the one owner of the
// tasks); a throw is recorded under "tasks-hub/<action>".
export function useTaskActions(): TaskActions {
  const { run, failed, error } = useRecordedAction("tasks-hub")
  const zone = useDisplayZone()

  const runWithUndo = async (action: string, write: () => TaskUndo) => {
    let undo: TaskUndo | undefined
    await run(action, async () => {
      undo = write()
    })
    return undo
  }

  return {
    setChecked: (uuid, isChecked) =>
      run("setChecked", async () => void setTaskDone(uuid, isChecked)),
    addTask: (target, content) =>
      run("add", async () => {
        refuseMissingClass(target)
        addTaskToEvent(target, cleanTaskText(content))
      }),
    changeTask: (uuid, { content, target }) =>
      runWithUndo("change", () => {
        if (target === undefined)
          return setTaskText(uuid, cleanTaskText(content ?? ""))
        refuseMissingClass(target)
        const text = content === undefined ? undefined : cleanTaskText(content)
        return attachTask(uuid, target, text)
      }),
    removeTask: (uuid) => runWithUndo("remove", () => deleteTask(uuid)),
    undoEdit: (undo) => run("undo", async () => undoTaskEdit(undo, zone)),
    failed,
    hasChanged: error instanceof EventChangedError,
  }
}
