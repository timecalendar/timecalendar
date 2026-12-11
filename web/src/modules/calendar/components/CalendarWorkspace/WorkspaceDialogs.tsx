import type { DistinctSubject } from "../../business/subjectOverrides"
import type { EventSelection } from "../../business/useEventSelection"
import type { WorkspaceDialogsState } from "../../business/useWorkspaceDialogs"
import type { WorkspaceSubjects } from "../../business/useWorkspaceSubjects"
import type { SavedCalendar, SyncedCalendar, WorkspaceEvent } from "../../types"
import { AddCalendarDialog } from "../AddCalendarDialog/AddCalendarDialog"
import { CourseSearchDialog } from "../CourseSearchDialog/CourseSearchDialog"
import { EventDetailSheet } from "../EventDetailSheet/EventDetailSheet"
import { ShortcutsDialogUI } from "../ShortcutsDialogUI"
import { SubjectEditorSheet } from "../SubjectEditorSheet/SubjectEditorSheet"
import { SubjectsManagerSheet } from "../SubjectsManagerSheet/SubjectsManagerSheet"

export type WorkspaceDialogsProps = {
  dialogs: WorkspaceDialogsState
  selection: EventSelection
  subjects: WorkspaceSubjects
  distinctSubjects: readonly DistinctSubject[]
  events: readonly WorkspaceEvent[]
  now: Date
  showCalendarNames: boolean
  onAdded: (calendar: SavedCalendar, synced: SyncedCalendar | null) => void
}

/** The workspace's sheets and dialogs, open or closed. */
export function WorkspaceDialogs({
  dialogs,
  selection,
  subjects,
  distinctSubjects,
  events,
  now,
  showCalendarNames,
  onAdded,
}: WorkspaceDialogsProps) {
  const { addDialog } = dialogs
  return (
    <>
      <EventDetailSheet
        editable
        event={selection.selectedEvent}
        open={selection.open}
        onClose={selection.closeEvent}
        occurrenceCount={subjects.occurrencesOf(selection.selectedEvent)}
        onCustomizeSubject={subjects.editSubjectOf}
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
        initialShared={addDialog.shared}
        onClose={dialogs.closeAddDialog}
        onAdded={onAdded}
      />
      <CourseSearchDialog
        open={dialogs.searchOpen}
        onClose={dialogs.closeSearch}
        events={events}
        now={now}
        onPick={selection.revealEvent}
        showCalendar={showCalendarNames}
      />
    </>
  )
}
