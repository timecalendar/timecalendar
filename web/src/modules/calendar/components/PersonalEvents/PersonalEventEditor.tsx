import { useTranslation } from "react-i18next"
import {
  changedEventFields,
  eventFieldsOf,
  type EventFormValues,
  type EventTime,
  findShown,
  followDate,
  intlClock,
  questionOfSeriesEdit,
} from "@timecalendar/client-core/events"
import { useMemo } from "react"
import { useToast } from "@/lib/useToast"
import type { EventSelection } from "../../business/useEventSelection"
import type { PersonalEventFormState } from "../../business/usePersonalEventForm"
import { useSavedMessage } from "../../business/useSavedMessage"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import { browserClock, seriesContentOf } from "../../store/seriesEdits"
import { PersonalEventFormSheet } from "./PersonalEventFormSheet"
import { useSeriesQuestion } from "./useSeriesQuestion"

export type PersonalEventEditorProps = {
  form: PersonalEventFormState
  /** The details under the form, which follow the date that it changes. */
  selection: Pick<EventSelection, "follow" | "goBack">
  onClose: () => void
  /** An event was added, or moved to another time. */
  onPlaced: (start: Date) => void
}

/** The date that the form is about, as the store has it now. */
function useDateOfForm({ date, initial }: PersonalEventFormState) {
  const personalEvents = useWorkspaceStore((state) => state.personalEvents)
  const dateMarks = useWorkspaceStore((state) => state.dateMarks)
  const tasks = useWorkspaceStore((state) => state.tasks)
  return useMemo(() => {
    if (!date) return null
    const content = seriesContentOf({ personalEvents, dateMarks, tasks })
    const shown = findShown(content, date, browserClock)
    const open = shown ? followDate(date.open, shown) : date.open
    return {
      isGone: shown === null,
      isOnlyThisDate: (time: EventTime) => {
        const saved = { ...initial, ...time }
        const question = questionOfSeriesEdit({
          open,
          edit: { do: "change", form: { opened: initial, saved } },
          content,
          clock: intlClock,
        })
        return question?.ask === "nothing" && question.sentence !== null
      },
    }
  }, [date, initial, personalEvents, dateMarks, tasks])
}

/** Adds an event of the student's own, or changes one. */
export function PersonalEventEditor({
  form,
  selection,
  onClose,
  onPlaced,
}: PersonalEventEditorProps) {
  const { open, eventId, date, initial, session } = form
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const isRemoved = useWorkspaceStore(
    (state) =>
      eventId !== null &&
      !state.personalEvents.some(({ id }) => id === eventId),
  )
  const shown = useDateOfForm(form)
  const gone = shown ? shown.isGone : isRemoved

  const finish = (message: string, undo: () => Promise<unknown>) => {
    toast.success(savedMessage(message), {
      action: { label: t("personalEvents.undo"), onClick: () => void undo() },
    })
    onClose()
  }

  const add = async (values: EventFormValues) => {
    const saved = await workspaceActions.addPersonalEvent(eventFieldsOf(values))
    if (!saved) return
    onPlaced(values.startsAt)
    finish(t("personalEvents.added"), saved.undo)
  }

  const series = useSeriesQuestion({
    deed: "change",
    title: initial.title,
    session,
    selection,
    onSaved: finish,
  })

  const save = async (values: EventFormValues) => {
    if (!open) return
    if (eventId === null || gone) return add(values)
    const changes = changedEventFields(values, initial)
    if (Object.keys(changes).length === 0) return onClose()
    if (date)
      return series.start({
        ...date,
        edit: { do: "change", form: { opened: initial, saved: values } },
      })
    const saved = await workspaceActions.changePersonalEvent(eventId, changes)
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
      {...(shown && { isOnlyThisDate: shown.isOnlyThisDate })}
      question={series.page}
      saveRef={series.openerRef}
      onSubmit={save}
      onClose={onClose}
    />
  )
}
