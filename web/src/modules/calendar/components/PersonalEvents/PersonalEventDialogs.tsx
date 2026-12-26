import Box from "@mui/material/Box"
import { useState, type MouseEvent, type RefObject } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import type { EventSelection } from "../../business/useEventSelection"
import { useFocusFallback } from "../../business/useFocusFallback"
import type { PersonalEventFormControls } from "../../business/usePersonalEventForm"
import type { WorkspaceTasks } from "../../business/tasks"
import { useIsMobile } from "../../business/useIsMobile"
import { eventInterval } from "../../business/dateHelpers"
import { movedBy, seenDateOf } from "../../business/personalEvents"
import { isInSeries } from "../../business/repeats"
import { useSavedMessage } from "../../business/useSavedMessage"
import type { TaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import type { WorkspaceEvent } from "../../types"
import { EventTasks } from "../Tasks/EventTasks"
import { PersonalEventDetailSheetUI } from "./PersonalEventDetailSheetUI"
import { PersonalEventEditor } from "./PersonalEventEditor"
import { useChangedMessage } from "./useChangedMessage"
import { type SeriesFollower, useSeriesQuestion } from "./useSeriesQuestion"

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

/** The store says itself where an edit puts a date (`moves`), to all that is open on it. */
const HEARD: SeriesFollower = { follow: () => {}, goBack: () => {} }

/** What is pressed there does nothing. The focus stays, which `inert` would take away. */
const ignorePress = (event: MouseEvent) => {
  event.preventDefault()
  event.stopPropagation()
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
  const { open, isGone, closeEvent } = selection

  useFocusFallback(mainRef, open || form.form?.open === true)

  // The form has its own message, over the details.
  useChangedMessage(
    selection,
    () => !form.form?.open && !(event && taskEditing.isWaiting(event)),
  )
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
    seen: event?.personalId ? seenDateOf(event.personalId, event) : null,
    selection: HEARD,
    onSaved: finishRemoval,
  })
  const removeWithTasks = async (shown: WorkspaceEvent, id: string) => {
    const { moves: before } = useWorkspaceStore.getState()
    const unsaved = await taskEditing.saveAll(shown)
    if (unsaved === "tooLong") toast.error(t("tasks.tooLongKept"))
    if (unsaved) return
    const { personalEvents, moves } = useWorkspaceStore.getState()
    const isDate =
      shown.day !== undefined ||
      personalEvents.some((row) => row.id === id && isInSeries(row))
    if (isDate) {
      // The first task of a date, just saved, gives it an event of its own.
      const on = movedBy(seenDateOf(id, shown), moves.slice(before.length))
      return on ? series.start({ ...on, edit: { do: "delete" } }) : undefined
    }
    const { start } = eventInterval(shown)
    const saved = await workspaceActions.removePersonalEvent(id, start)
    if (saved) finishRemoval(t("personalEvents.removed"), saved.undo)
  }
  const remove = async () => {
    if (!event?.personalId || isRemoving || isGone) return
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
        onEdit={() => event && !isGone && form.openEdit(event)}
        onRemove={() => void remove()}
        isNarrow={isNarrow}
        question={series.page}
        removeRef={series.openerRef}
        tasks={
          event && (
            // Nothing is typed in tasks that are on their way out.
            <Box
              inert={isRemoving}
              onClickCapture={isGone ? ignorePress : undefined}
            >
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
          selection={HEARD}
          onClose={form.close}
          onPlaced={onPlaced}
        />
      )}
    </>
  )
}
