import { useQueryClient } from "@tanstack/react-query"
import { Suspense, useCallback, useMemo } from "react"
import { ErrorBoundary } from "react-error-boundary"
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
import { CourseSearchDialog } from "../CourseSearchDialog/CourseSearchDialog"
import { EventDetailSheet } from "../EventDetailSheet/EventDetailSheet"
import { HiddenClassesSheet } from "../HiddenClasses/HiddenClassesSheet"
import { ShortcutsDialogUI } from "../ShortcutsDialogUI"
import { SubjectEditorSheet } from "../SubjectEditorSheet/SubjectEditorSheet"
import { SubjectsManagerSheet } from "../SubjectsManagerSheet/SubjectsManagerSheet"
import { EventTasks } from "../Tasks/EventTasks"
import { TasksSheet } from "../Tasks/TasksSheet"
import { DialogDownloadErrorSheet } from "./DialogDownloadErrorSheet"
import {
  ADD_CALENDAR_DIALOG_KEY,
  DownloadedAddCalendarDialog,
} from "./DownloadedAddCalendarDialog"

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

/**
 * The workspace's sheets and dialogs. Offline-essential dialogs stay eager;
 * `AddCalendarDialog` downloads on demand with retryable recovery so an
 * offline chunk failure never crashes the workspace.
 */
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
  const queryClient = useQueryClient()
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
        open={selection.open && selectedClass !== null}
        onClose={selection.closeEvent}
        occurrenceCount={
          selectedClass ? subjects.occurrencesOf(selectedClass) : undefined
        }
        onCustomizeSubject={subjects.editSubjectOf}
        onHidden={onHidden}
        tasks={
          selectedClass ? (
            <EventTasks
              event={selectedClass}
              tasks={tasks.tasksOf(selectedClass)}
              editing={taskEditing}
            />
          ) : undefined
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
      {subjects.editingSubject !== null && (
        <SubjectEditorSheet
          subject={subjects.editingSubject}
          open
          onClose={subjects.stopEditing}
        />
      )}
      <ShortcutsDialogUI
        open={dialogs.shortcutsOpen}
        onClose={dialogs.closeShortcuts}
      />
      {addDialog.open && (
        <ErrorBoundary
          resetKeys={[addDialog.session]}
          onReset={() => {
            void queryClient.resetQueries({
              queryKey: ADD_CALENDAR_DIALOG_KEY,
            })
          }}
          fallbackRender={({ resetErrorBoundary }) => (
            <DialogDownloadErrorSheet
              onClose={() => {
                void queryClient.resetQueries({
                  queryKey: ADD_CALENDAR_DIALOG_KEY,
                })
                dialogs.closeAddDialog()
              }}
              onRetry={resetErrorBoundary}
            />
          )}
        >
          <Suspense fallback={null}>
            <DownloadedAddCalendarDialog
              key={addDialog.session}
              open={addDialog.open}
              initialTab={addDialog.tab}
              replaces={addDialog.replaces}
              onClose={dialogs.closeAddDialog}
              onAdded={onAdded}
              onNewEvent={onNewEvent}
            />
          </Suspense>
        </ErrorBoundary>
      )}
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
