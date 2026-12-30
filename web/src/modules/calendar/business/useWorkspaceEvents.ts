import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useShallow } from "zustand/react/shallow"
import { useWorkspaceStore } from "../store/calendarStore"
import { DEFAULT_CALENDAR_NAME } from "../store/workspaceDefaults"
import type { SavedCalendar, WorkspaceEvent } from "../types"
import { matchMarks } from "./classMarks"
import {
  firstDates,
  inOrder,
  splitEvents,
  type TimetableEvents,
} from "./eventDates"
import {
  collectGoneClasses,
  collectHiddenClasses,
  collectHiddenNames,
  type HiddenClasses,
  hiddenTest,
} from "./hiddenClasses"
import { collectTaskClasses } from "./taskList"
import {
  matchWorkspaceTasks,
  type Task,
  tasksByDate,
  withEditedTasks,
  withTaskCounts,
} from "./tasks"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
  mergeVisibleEvents,
} from "./workspaceEvents"

const NO_TASKS: readonly Task[] = []

/**
 * The courses of the visible calendars (their cached events) without those the
 * student hid, restyled by the student's subject rules, and the events of the
 * student's own. Nothing that hides or marks a class reads the second ones. Nothing here
 * depends on the days on screen: `eventDates.ts` gives the dates to show.
 *
 * `editedTasks` stay on screen even when another tab removes them.
 */
export function useWorkspaceEvents(editedTasks: readonly Task[] = NO_TASKS) {
  const { t } = useTranslation("calendar")
  const {
    calendars,
    eventCache,
    subjects,
    examOverrides,
    classMarks,
    hiddenSubjects,
    personalEvents,
    dateMarks,
    tasks: savedTasks,
  } = useWorkspaceStore(
    useShallow((state) => ({
      calendars: state.calendars,
      eventCache: state.eventCache,
      subjects: state.subjects,
      examOverrides: state.examOverrides,
      classMarks: state.classMarks,
      hiddenSubjects: state.hiddenSubjects,
      personalEvents: state.personalEvents,
      dateMarks: state.dateMarks,
      tasks: state.tasks,
    })),
  )
  const eventsFor = useCallback(
    (calendar: SavedCalendar) => eventCache[calendar.token]?.events ?? [],
    [eventCache],
  )

  const rawEvents = useMemo(
    () => mergeVisibleEvents(calendars, eventsFor),
    [calendars, eventsFor],
  )
  const marks = useMemo(
    () => matchMarks(classMarks, calendars, eventCache),
    [classMarks, calendars, eventCache],
  )
  const hasExamMarks = useMemo(
    () => marks.marked.some((m) => m.exam !== undefined),
    [marks],
  )
  const restyle = useCallback(
    (raw: readonly WorkspaceEvent[]) =>
      applyWorkspaceOverrides(
        raw,
        subjects,
        examOverrides,
        hasExamMarks ? (event) => marks.marksOf(event)?.exam : undefined,
      ),
    [subjects, examOverrides, marks, hasExamMarks],
  )
  const classes = useMemo(() => {
    if (hiddenSubjects.length === 0 && marks.marked.length === 0)
      return restyle(rawEvents)
    const isHidden = hiddenTest(hiddenSubjects, marks)
    return restyle(rawEvents.filter((event) => !isHidden(event)))
  }, [rawEvents, hiddenSubjects, marks, restyle])
  const groupName = t("personalEvents.groupName")
  const own = useMemo(
    () => splitEvents({ rows: personalEvents, marks: dateMarks }, groupName),
    [personalEvents, dateMarks, groupName],
  )
  const firstOfSeries = useMemo(() => firstDates(own.series), [own])
  const tasks = useMemo(
    () =>
      tasksByDate(
        matchWorkspaceTasks(
          withEditedTasks(savedTasks, editedTasks),
          calendars,
          eventCache,
          personalEvents,
        ),
        firstOfSeries,
      ),
    [
      savedTasks,
      editedTasks,
      calendars,
      eventCache,
      personalEvents,
      firstOfSeries,
    ],
  )
  const ordered = useMemo(() => inOrder(classes, own.once), [classes, own])
  const events = useMemo(
    (): TimetableEvents => ({
      once: withTaskCounts(ordered, tasks),
      series: own.series,
      tasksOf: tasks.tasksOf,
    }),
    [ordered, own, tasks],
  )
  const taskEvents = useMemo(() => {
    const shown = new Set(events.once.map(({ key }) => key))
    // One date can be the first of two events of a series.
    const first = new Map(
      [...firstOfSeries.values()].map((event) => [event.key, event]),
    )
    return [
      ...restyle(collectTaskClasses(tasks, calendars)).map((event) =>
        shown.has(event.key) ? event : { ...event, isHidden: true },
      ),
      ...events.once.filter(
        ({ personalId }) =>
          personalId !== undefined && tasks.personalEvents.has(personalId),
      ),
      ...[...first.values()].filter((event) => tasks.tasksOf(event).length > 0),
    ]
  }, [events, firstOfSeries, tasks, calendars, restyle])
  const distinctSubjects = useMemo(
    () => collectDistinctSubjects(rawEvents, subjects, examOverrides),
    [rawEvents, subjects, examOverrides],
  )

  const hidden = useMemo(
    (): HiddenClasses => ({
      names: collectHiddenNames(hiddenSubjects, distinctSubjects),
      classes: restyle(collectHiddenClasses(marks, calendars)),
      gone: collectGoneClasses(marks),
    }),
    [hiddenSubjects, distinctSubjects, restyle, marks, calendars],
  )

  const visibleCalendars = useMemo(
    () => calendars.filter((calendar) => calendar.visible),
    [calendars],
  )
  const workspaceName =
    visibleCalendars.length === 1
      ? visibleCalendars[0]!.name
      : DEFAULT_CALENDAR_NAME
  const openTaskCount = useMemo(
    () => savedTasks.filter(({ done }) => !done).length,
    [savedTasks],
  )

  return {
    calendars,
    events,
    tasks,
    /** The classes and events that have tasks, hidden ones too. */
    taskEvents,
    openTaskCount,
    /**
     * A calendar, an event of the student's own, or a task that is left once its
     * calendar is removed: there is a timetable.
     */
    hasTimetable:
      calendars.length + personalEvents.length + savedTasks.length > 0,
    distinctSubjects,
    hidden,
    marks,
    workspaceName,
    /** Several calendars are shown: events name their calendar. */
    showCalendarNames: visibleCalendars.length > 1,
  }
}
