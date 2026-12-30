import { useCallback, useMemo } from "react"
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
import { AddCalendarDialog } from "../AddCalendarDialog/AddCalendarDialog"
import { CourseSearchDialog } from "../CourseSearchDialog/CourseSearchDialog"
import { EventDetailSheet } from "../EventDetailSheet/EventDetailSheet"
import { HiddenClassesSheet } from "../HiddenClasses/HiddenClassesSheet"
import { ShortcutsDialogUI } from "../ShortcutsDialogUI"
import { SubjectEditorSheet } from "../SubjectEditorSheet/SubjectEditorSheet"
import { SubjectsManagerSheet } from "../SubjectsManagerSheet/SubjectsManagerSheet"
import { EventTasks } from "../Tasks/EventTasks"
import { TasksSheet } from "../Tasks/TasksSheet"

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

const EMPTY_EVENTS: readonly WorkspaceEvent[] = []

/** The workspace's sheets and dialogs, open or closed. */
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
        : EMPTY_EVENTS,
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
      <EventDetailSheet
        editable
        event={selectedClass}
        open={selection.open}
        onClose={selection.closeEvent}
        occurrenceCount={subjects.occurrencesOf(selectedClass)}
        onCustomizeSubject={subjects.editSubjectOf}
        onHidden={onHidden}
        tasks={
          selectedClass && (
            <EventTasks
              event={selectedClass}
              tasks={tasks.tasksOf(selectedClass)}
              editing={taskEditing}
            />
          )
        }
      />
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
      <HiddenClassesSheet
        open={dialogs.hiddenOpen}
        hidden={hidden}
        onClose={dialogs.closeHidden}
      />
      <SubjectsManagerSheet
        open={dialogs.subjectsOpen}
        subjects={distinctSubjects}
        onSelectSubject={subjects.editSubject}
        onClose={dialogs.closeSubjects}
      />
      <SubjectEditorSheet
        subject={subjects.editingSubject}
        open={subjects.editingSubject !== null}
        onClose={subjects.stopEditing}
      />
      <ShortcutsDialogUI
        open={dialogs.shortcutsOpen}
        onClose={dialogs.closeShortcuts}
      />
      <AddCalendarDialog
        key={addDialog.session}
        open={addDialog.open}
        initialTab={addDialog.tab}
        replaces={addDialog.replaces}
        onClose={dialogs.closeAddDialog}
        onAdded={onAdded}
        onNewEvent={onNewEvent}
      />
      <CourseSearchDialog
        open={dialogs.searchOpen}
        onClose={dialogs.closeSearch}
        events={searchable}
        readExams={readExams}
        now={now}
        onPick={selection.revealEvent}
        showCalendar={showCalendarNames}
      />
    </>
  )
}
