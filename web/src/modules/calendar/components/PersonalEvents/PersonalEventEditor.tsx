import { useTranslation } from "react-i18next"
import {
  changedEventFields,
  eventFieldsOf,
  type EventFormValues,
} from "@timecalendar/client-core/events"
import { useToast } from "@/lib/useToast"
import type { PersonalEventFormState } from "../../business/usePersonalEventForm"
import { useSavedMessage } from "../../business/useSavedMessage"
import { useFormActions, useWorkspaceStore } from "../../store/calendarStore"
import { PersonalEventFormSheet } from "./PersonalEventFormSheet"

export type PersonalEventEditorProps = {
  form: PersonalEventFormState
  onClose: () => void
  /** An event was added, or moved to another time. */
  onPlaced: (start: Date) => void
}

/** Adds an event of the student's own, or changes one. */
export function PersonalEventEditor({
  form: { open, eventId, initial },
  onClose,
  onPlaced,
}: PersonalEventEditorProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const actions = useFormActions()
  const gone = useWorkspaceStore(
    (state) =>
      eventId !== null &&
      !state.personalEvents.some(({ id }) => id === eventId),
  )

  const finish = (message: string, undo: () => Promise<unknown>) => {
    toast.success(savedMessage(message), {
      action: { label: t("personalEvents.undo"), onClick: () => void undo() },
    })
    onClose()
  }

  const add = async (values: EventFormValues) => {
    const saved = await actions.addPersonalEvent(eventFieldsOf(values))
    if (!saved) return
    onPlaced(values.startsAt)
    finish(t("personalEvents.added"), saved.undo)
  }

  const save = async (values: EventFormValues) => {
    if (!open) return
    if (eventId === null || gone) return add(values)
    const changes = changedEventFields(values, initial)
    if (Object.keys(changes).length === 0) return onClose()
    const saved = await actions.changePersonalEvent(eventId, changes)
    if (!saved) return
    // Another tab removed it before this one heard of it.
    if (!saved.value) return add(values)
    if (changes.time) onPlaced(changes.time.startsAt)
    finish(t("personalEvents.changed"), saved.undo)
  }

  return (
    <PersonalEventFormSheet
      open={open}
      mode={eventId === null ? "new" : "edit"}
      initialValues={initial}
      gone={open && gone}
      onSubmit={save}
      onClose={onClose}
    />
  )
}
