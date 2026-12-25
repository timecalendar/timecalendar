import Box from "@mui/material/Box"
import { useState, type RefObject } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import type { EventSelection } from "../../business/useEventSelection"
import { useFocusFallback } from "../../business/useFocusFallback"
import type { PersonalEventFormControls } from "../../business/usePersonalEventForm"
import type { WorkspaceTasks } from "../../business/tasks"
import { useIsMobile } from "../../business/useIsMobile"
import { eventInterval } from "../../business/dateHelpers"
import { isInSeries } from "../../business/repeats"
import { useSavedMessage } from "../../business/useSavedMessage"
import type { TaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import type { WorkspaceEvent } from "../../types"
import { EventTasks } from "../Tasks/EventTasks"
import { PersonalEventDetailSheetUI } from "./PersonalEventDetailSheetUI"
import { PersonalEventEditor } from "./PersonalEventEditor"
import { useSeriesQuestion } from "./useSeriesQuestion"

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
  const isNarrow = useIsMobile()
  const event = selection.selectedEvent?.personalId
    ? selection.selectedEvent
    : null
  const { open, closeEvent } = selection

  useFocusFallback(mainRef, open || form.form?.open === true)

  const [isRemoving, setRemoving] = useState(false)
  const finishRemoval = (message: string, undo: () => Promise<unknown>) => {
    closeEvent()
    toast.success(savedMessage(message), {
      action: { label: t("personalEvents.undo"), onClick: () => void undo() },
    })
  }
  const series = useSeriesQuestion({
    deed: "remove",
    title: event?.title ?? "",
    session: selection.session,
    selection,
    onSaved: finishRemoval,
  })
  const removeWithTasks = async (shown: WorkspaceEvent, id: string) => {
    const unsaved = await taskEditing.saveAll(shown)
    if (unsaved === "tooLong") toast.error(t("tasks.tooLongKept"))
    if (unsaved) return
    const { personalEvents } = useWorkspaceStore.getState()
    if (personalEvents.some((row) => row.id === id && isInSeries(row)))
      return series.start({
        open: { event: id, day: shown.day ?? null },
        shownAt: eventInterval(shown).start,
        edit: { do: "delete" },
      })
    const saved = await workspaceActions.removePersonalEvent(id)
    if (saved) finishRemoval(t("personalEvents.removed"), saved.undo)
  }
  const remove = async () => {
    if (!event?.personalId || isRemoving) return
    setRemoving(true)
    await removeWithTasks(event, event.personalId)
    setRemoving(false)
  }

  return (
    <>
      <PersonalEventDetailSheetUI
        event={event}
        open={open}
        onClose={closeEvent}
        onEdit={() => event && form.openEdit(event)}
        onRemove={() => void remove()}
        isNarrow={isNarrow}
        question={series.page}
        removeRef={series.openerRef}
        tasks={
          event && (
            // Nothing is typed in tasks that are on their way out.
            <Box inert={isRemoving}>
              <EventTasks
                // Not its own key: a date gets another one with its first task.
                key={selection.session}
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
          selection={selection}
          onClose={form.close}
          onPlaced={onPlaced}
        />
      )}
    </>
  )
}
