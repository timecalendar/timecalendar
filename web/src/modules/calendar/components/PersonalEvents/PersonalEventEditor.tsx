import {
  changedEventFields,
  eventFieldsOf,
  type EventFormValues,
  onDayOf,
  type RepeatForm,
} from "@timecalendar/client-core/events"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import { browserClock } from "../../business/dateHelpers"
import type { PersonalEventFormState } from "../../business/usePersonalEventForm"
import { useSavedMessage } from "../../business/useSavedMessage"
import { workspaceActions } from "../../store/calendarStore"
import type { FormHelpers } from "../../types"
import {
  type FormNotice,
  PersonalEventFormSheet,
} from "./PersonalEventFormSheet"
import type { RepeatOffer } from "./useRepeatOffer"
import { useSeriesQuestion } from "./useSeriesQuestion"
import { changeOf, useStoredEvent } from "./useStoredEvent"

export type PersonalEventEditorProps = {
  form: PersonalEventFormState
  /** Null while there is nothing to show of a repetition. */
  repeatOffer: RepeatOffer | null
  onClose: () => void
  /** An event was added, or moved to another time. */
  onPlaced: (start: Date) => void
}

/** Adds an event of the student's own, or changes one. */
export function PersonalEventEditor({
  form,
  repeatOffer,
  onClose,
  onPlaced,
}: PersonalEventEditorProps) {
  const { open, session } = form
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const {
    state,
    seen,
    initial,
    readSeen,
    isOfSeries,
    hasOtherDates,
    isNewEvent,
    isOnlyThisDate,
    readRepeat,
  } = useStoredEvent(form)
  const repeating = useMemo(
    () => repeatOffer && { ...repeatOffer, read: readRepeat },
    [repeatOffer, readRepeat],
  )

  const gone = hasOtherDates ? "goneAlone" : "gone"
  const notice: FormNotice | null =
    state === "changed" ? "changed" : state === "gone" ? gone : null

  const finish = (message: string, undo: () => Promise<unknown>) => {
    toast.success(savedMessage(message), {
      action: { label: t("personalEvents.undo"), onClick: () => void undo() },
    })
    onClose()
  }

  /** Also the event that is gone: only once the form says so, and while it is true. */
  const add = async (
    values: EventFormValues,
    created: RepeatForm["created"] = null,
  ) => {
    const fields = { ...eventFieldsOf(values), ...created }
    // Picked once the student knows that the other dates are there, a rule is another series.
    const withItsSeries = Boolean(fields.repeat) && !isNewEvent
    const saved = await workspaceActions.addPersonalEvent(
      fields,
      seen && { seen, withItsSeries },
    )
    if (!saved) return
    onPlaced(fields.time.startsAt)
    finish(t("personalEvents.added"), saved.undo)
  }

  const series = useSeriesQuestion({
    deed: "change",
    title: initial.title,
    session,
    seen,
    isOver: state !== "found",
    onSaved: finish,
  })

  const save = async (
    values: EventFormValues,
    _: FormHelpers<EventFormValues>,
    repeat: RepeatForm | null,
    replacedDay: Date | null,
  ) => {
    if (!open) return
    // What is typed stays, and nothing is added a second time.
    if (state === "away" || state === "changed")
      return workspaceActions.sayEventChanged()
    if (seen === null || state === "gone") return add(values, repeat?.created)
    // The fields were checked meanwhile.
    const now = readSeen()
    if (!now) return workspaceActions.sayEventChanged()
    const changes = changedEventFields(values, initial)
    const isRepeatChanged = repeat?.isChanged === true
    if (!isRepeatChanged && Object.keys(changes).length === 0) return onClose()
    if (isOfSeries || isRepeatChanged) {
      const opened = replacedDay
        ? onDayOf(initial, replacedDay, browserClock)
        : initial
      const isSaved = await series.start({
        ...now,
        edit: changeOf({ opened, saved: values }, repeat?.edit),
      })
      // The details follow the date of a series, and nothing follows a lone event.
      const placed = repeat?.first ?? changes.time?.startsAt
      if (isSaved && !isOfSeries && placed) onPlaced(placed)
      return
    }
    const saved = await workspaceActions.changeOnce(now, changes)
    if (!saved) return
    // Another place removed or changed it, and the form does not say so yet.
    if (!saved.value) return workspaceActions.sayEventChanged()
    if (changes.time) onPlaced(changes.time.startsAt)
    finish(t("personalEvents.changed"), saved.undo)
  }

  return (
    <PersonalEventFormSheet
      open={open}
      mode={seen === null ? "new" : "edit"}
      initialValues={initial}
      notice={open ? notice : null}
      isNewEvent={isNewEvent}
      isOnlyThisDate={isOnlyThisDate}
      repeating={repeating}
      question={series.page}
      saveRef={series.openerRef}
      onSubmit={save}
      onClose={onClose}
    />
  )
}
