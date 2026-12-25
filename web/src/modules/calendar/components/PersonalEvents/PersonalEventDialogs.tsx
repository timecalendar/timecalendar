import Box from "@mui/material/Box"
import { useEffect, useState, type RefObject } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import type { EventSelection } from "../../business/useEventSelection"
import { useFocusFallback } from "../../business/useFocusFallback"
import type { PersonalEventFormControls } from "../../business/usePersonalEventForm"
import type { WorkspaceTasks } from "../../business/tasks"
import { useSavedMessage } from "../../business/useSavedMessage"
import type { TaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import type { WorkspaceEvent } from "../../types"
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

  const [isRemoving, setRemoving] = useState(false)
  const removeWithTasks = async (shown: WorkspaceEvent, id: string) => {
    const unsaved = await taskEditing.saveAll(shown)
    if (unsaved === "tooLong") toast.error(t("tasks.tooLongKept"))
    return unsaved ? null : workspaceActions.removePersonalEvent(id)
  }
  const remove = async () => {
    if (!event?.personalId || isRemoving) return
    setRemoving(true)
    const saved = await removeWithTasks(event, event.personalId)
    setRemoving(false)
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
            // Nothing is typed in tasks that are on their way out.
            <Box inert={isRemoving}>
              <EventTasks
                key={event.key}
                event={event}
                tasks={tasks.tasksOf(event)}
                editing={taskEditing}
              />
            </Box>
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
