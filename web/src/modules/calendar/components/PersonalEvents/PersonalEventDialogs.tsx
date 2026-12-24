import { useEffect, type RefObject } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import type { EventSelection } from "../../business/useEventSelection"
import { useFocusFallback } from "../../business/useFocusFallback"
import type { PersonalEventFormControls } from "../../business/usePersonalEventForm"
import type { WorkspaceTasks } from "../../business/tasks"
import { useSavedMessage } from "../../business/useSavedMessage"
import type { TaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import { EventTasks } from "../Tasks/EventTasks"
import { PersonalEventDetailSheetUI } from "./PersonalEventDetailSheetUI"
import { PersonalEventEditor } from "./PersonalEventEditor"

export type PersonalEventDialogsProps = {
  selection: EventSelection
  form: PersonalEventFormControls
  /** An event was added, or moved to another time. */
  onPlaced: (start: Date) => void
  /** Takes the focus when what opened a dialog is gone. */
  mainRef: RefObject<HTMLElement | null>
  tasks: WorkspaceTasks
  taskEditing: TaskEditing
}

/** The details and the form of the student's own events. */
export function PersonalEventDialogs({
  selection,
  form,
  onPlaced,
  mainRef,
  tasks,
  taskEditing,
}: PersonalEventDialogsProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const event = selection.selectedEvent?.personalId
    ? selection.selectedEvent
    : null
  const exists = useWorkspaceStore((state) =>
    state.personalEvents.some(({ id }) => id === event?.personalId),
  )

  useFocusFallback(mainRef, selection.open || form.form?.open === true)

  // Removed in another tab: an undo there must not open the details again here.
  const { open, closeEvent } = selection
  const removed = open && event !== null && !exists
  useEffect(() => {
    if (removed) closeEvent()
  }, [removed, closeEvent])

  const remove = async () => {
    if (!event?.personalId) return
    const saved = await workspaceActions.removePersonalEvent(event.personalId)
    if (!saved) return
    closeEvent()
    toast.success(savedMessage(t("personalEvents.removed")), {
      action: {
        label: t("personalEvents.undo"),
        onClick: () => void saved.undo(),
      },
    })
  }

  return (
    <>
      <PersonalEventDetailSheetUI
        event={event}
        open={open && exists}
        onClose={closeEvent}
        onEdit={() => event?.personalId && form.openEdit(event.personalId)}
        onRemove={() => void remove()}
        tasks={
          event && (
            <EventTasks
              key={event.key}
              event={event}
              tasks={tasks.tasksOf(event)}
              editing={taskEditing}
            />
          )
        }
      />
      {form.form && (
        <PersonalEventEditor
          key={form.form.session}
          form={form.form}
          onClose={form.close}
          onPlaced={onPlaced}
        />
      )}
    </>
  )
}
