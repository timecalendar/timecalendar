import { useCallback, useMemo } from "react"
import { useShallow } from "zustand/react/shallow"
import { useWorkspaceStore } from "../store/calendarStore"
import { DEFAULT_CALENDAR_NAME } from "../store/workspaceDefaults"
import type { SavedCalendar, WorkspaceEvent } from "../types"
import { matchMarks } from "./classMarks"
import {
  collectGoneClasses,
  collectHiddenClasses,
  collectHiddenNames,
  type HiddenClasses,
  hiddenTest,
} from "./hiddenClasses"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
  mergeVisibleEvents,
} from "./workspaceEvents"

/**
 * The courses of the visible calendars (their cached events) without those the
 * student hid, restyled by the student's subject rules.
 */
export function useWorkspaceEvents() {
  const {
    calendars,
    eventCache,
    subjects,
    examOverrides,
    classMarks,
    hiddenSubjects,
  } = useWorkspaceStore(
    useShallow((state) => ({
      calendars: state.calendars,
      eventCache: state.eventCache,
      subjects: state.subjects,
      examOverrides: state.examOverrides,
      classMarks: state.classMarks,
      hiddenSubjects: state.hiddenSubjects,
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
  const restyle = useCallback(
    (raw: readonly WorkspaceEvent[]) =>
      applyWorkspaceOverrides(
        raw,
        subjects,
        examOverrides,
        (event) => marks.marksOf(event)?.exam,
      ),
    [subjects, examOverrides, marks],
  )
  const events = useMemo(() => {
    const isHidden = hiddenTest(hiddenSubjects, marks)
    return restyle(rawEvents.filter((event) => !isHidden(event)))
  }, [rawEvents, hiddenSubjects, marks, restyle])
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

  const visibleCalendars = calendars.filter((calendar) => calendar.visible)
  const workspaceName =
    visibleCalendars.length === 1
      ? visibleCalendars[0]!.name
      : DEFAULT_CALENDAR_NAME

  return {
    calendars,
    events,
    distinctSubjects,
    hidden,
    marks,
    workspaceName,
    /** Several calendars are shown: events name their calendar. */
    showCalendarNames: visibleCalendars.length > 1,
  }
}
