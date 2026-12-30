import { lazy, Suspense, useCallback, useMemo } from "react"
import {
  isExamApart,
  nextDates,
  type TimetableEvents,
} from "../../business/eventDates"
import type { HiddenClasses } from "../../business/hiddenClasses"
import { hasOtherTexts } from "../../business/repeats"
import type { DistinctSubject } from "../../business/subjectOverrides"
import type { WorkspaceTasks } from "../../business/tasks"
import type { EventSelection } from "../../business/useEventSelection"
import type { TaskEditing } from "../../business/useTaskEditing"
import type { WorkspaceDialogsState } from "../../business/useWorkspaceDialogs"
import type { WorkspaceSubjects } from "../../business/useWorkspaceSubjects"
import type { SavedCalendar, SyncedCalendar, WorkspaceEvent } from "../../types"

const AddCalendarDialog = lazy(() =>
  import("../AddCalendarDialog/AddCalendarDialog").then((m) => ({
    default: m.AddCalendarDialog,
  })),
)
const CourseSearchDialog = lazy(() =>
  import("../CourseSearchDialog/CourseSearchDialog").then((m) => ({
    default: m.CourseSearchDialog,
  })),
)
const EventDetailSheet = lazy(() =>
  import("../EventDetailSheet/EventDetailSheet").then((m) => ({
    default: m.EventDetailSheet,
  })),
)
const HiddenClassesSheet = lazy(() =>
  import("../HiddenClasses/HiddenClassesSheet").then((m) => ({
    default: m.HiddenClassesSheet,
  })),
)
const ShortcutsDialogUI = lazy(() =>
  import("../ShortcutsDialogUI").then((m) => ({
    default: m.ShortcutsDialogUI,
  })),
)
import { SubjectEditorSheet } from "../SubjectEditorSheet/SubjectEditorSheet"
const SubjectsManagerSheet = lazy(() =>
  import("../SubjectsManagerSheet/SubjectsManagerSheet").then((m) => ({
    default: m.SubjectsManagerSheet,
  })),
)
const EventTasks = lazy(() =>
  import("../Tasks/EventTasks").then((m) => ({
    default: m.EventTasks,
  })),
)
const TasksSheet = lazy(() =>
  import("../Tasks/TasksSheet").then((m) => ({
    default: m.TasksSheet,
  })),
)

export type WorkspaceDialogsProps = {
  dialogs: WorkspaceDialogsState
  selection: EventSelection
  subjects: WorkspaceSubjects
  distinctSubjects: readonly DistinctSubject[]
  hidden: HiddenClasses
  events: TimetableEvents
  tasks: WorkspaceTasks
  taskEvents: readonly WorkspaceEvent[]
  taskEditing: TaskEditing
  now: Date
  showCalendarNames: boolean
  onAdded: (calendar: SavedCalendar, synced: SyncedCalendar | null) => void
  onNewEvent: () => void
  /** The event of the open details was hidden. */
  onHidden: () => void
}

/** The workspace's sheets and dialogs, loaded lazily when opened. */
export function WorkspaceDialogs({
  dialogs,
  selection,
  subjects,
  distinctSubjects,
  hidden,
  events,
  tasks,
  taskEvents,
  taskEditing,
  now,
  showCalendarNames,
  onAdded,
  onNewEvent,
  onHidden,
}: WorkspaceDialogsProps) {
  const { addDialog } = dialogs
  const selectedClass = selection.selectedEvent?.personalId
    ? null
    : selection.selectedEvent
  const searchable = useMemo(
    () =>
      dialogs.searchOpen
        ? nextDates(events, now, { hasOwnLine: hasOtherTexts })
        : [],
    [dialogs.searchOpen, events, now],
  )
  const readExams = useCallback(
    () =>
      nextDates(events, now, {
        hasOwnLine: (a, b) => hasOtherTexts(a, b) || isExamApart(a, b),
      }),
    [events, now],
  )
  return (
    <>
      {selection.open && selectedClass && (
        <Suspense fallback={null}>
          <EventDetailSheet
            editable
            event={selectedClass}
            open={selection.open}
            onClose={selection.closeEvent}
            occurrenceCount={subjects.occurrencesOf(selectedClass)}
            onCustomizeSubject={subjects.editSubjectOf}
            onHidden={onHidden}
            tasks={
              <Suspense fallback={null}>
                <EventTasks
                  event={selectedClass}
                  tasks={tasks.tasksOf(selectedClass)}
                  editing={taskEditing}
                />
              </Suspense>
            }
          />
        </Suspense>
      )}
      {dialogs.tasksOpen && (
        <Suspense fallback={null}>
          <TasksSheet
            open={dialogs.tasksOpen}
            onClose={dialogs.closeTasks}
            tasks={tasks}
            taskEvents={taskEvents}
            events={events.once}
            now={now}
            showCalendarNames={showCalendarNames}
            editing={taskEditing}
            onOpenEvent={(event) => {
              dialogs.closeTasks()
              selection.revealEvent(event)
            }}
          />
        </Suspense>
      )}
      {dialogs.hiddenOpen && (
        <Suspense fallback={null}>
          <HiddenClassesSheet
            open={dialogs.hiddenOpen}
            hidden={hidden}
            onClose={dialogs.closeHidden}
          />
        </Suspense>
      )}
      {dialogs.subjectsOpen && (
        <Suspense fallback={null}>
          <SubjectsManagerSheet
            open={dialogs.subjectsOpen}
            subjects={distinctSubjects}
            onSelectSubject={subjects.editSubject}
            onClose={dialogs.closeSubjects}
          />
        </Suspense>
      )}
      {subjects.editingSubject !== null && (
        <SubjectEditorSheet
          subject={subjects.editingSubject}
          open
          onClose={subjects.stopEditing}
        />
      )}
      {dialogs.shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsDialogUI
            open={dialogs.shortcutsOpen}
            onClose={dialogs.closeShortcuts}
          />
        </Suspense>
      )}
      {addDialog.open && (
        <Suspense fallback={null}>
          <AddCalendarDialog
            key={addDialog.session}
            open={addDialog.open}
            initialTab={addDialog.tab}
            replaces={addDialog.replaces}
            onClose={dialogs.closeAddDialog}
            onAdded={onAdded}
            onNewEvent={onNewEvent}
          />
        </Suspense>
      )}
      {dialogs.searchOpen && (
        <Suspense fallback={null}>
          <CourseSearchDialog
            open={dialogs.searchOpen}
            onClose={dialogs.closeSearch}
            events={searchable}
            readExams={readExams}
            now={now}
            onPick={selection.revealEvent}
            showCalendar={showCalendarNames}
          />
        </Suspense>
      )}
    </>
  )
}
