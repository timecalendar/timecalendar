import { useTranslation } from "react-i18next"
import {
  changedEventFields,
  eventFieldsOf,
  type EventFormValues,
  type EventTime,
  findAgain,
  findShown,
  openOf,
  questionOfSeriesEdit,
  type SeenDate,
  seenOf,
} from "@timecalendar/client-core/events"
import { useMemo, useState } from "react"
import { useToast } from "@/lib/useToast"
import { browserClock } from "../../business/dateHelpers"
import type { PersonalEventFormState } from "../../business/usePersonalEventForm"
import { useSavedMessage } from "../../business/useSavedMessage"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import { PersonalEventFormSheet } from "./PersonalEventFormSheet"
import { type SeriesFollower, useSeriesQuestion } from "./useSeriesQuestion"

export type PersonalEventEditorProps = {
  form: PersonalEventFormState
  /** The details under the form, which follow the date that it changes. */
  selection: SeriesFollower
  onClose: () => void
  /** An event was added, or moved to another time. */
  onPlaced: (start: Date) => void
}

const isSameLook = (a: SeenDate, b: SeenDate) =>
  a.event === b.event &&
  a.isOnce === b.isOnce &&
  a.shownAt.getTime() === b.shownAt.getTime()

/** An event that does not repeat, at this moment. */
const onceAt = (event: string, shownAt: Date): SeenDate => ({
  event,
  isOnce: true,
  shownAt,
  name: null,
})

/**
 * The date that the form is about, where the store has it now. The form stays on it like
 * the details, and never closes: while the date is missing, only the very same one is it.
 */
function useDateOfForm({ date, initial }: PersonalEventFormState) {
  const personalEvents = useWorkspaceStore((state) => state.personalEvents)
  const dateMarks = useWorkspaceStore((state) => state.dateMarks)
  const tasks = useWorkspaceStore((state) => state.tasks)
  const [last, setLast] = useState({ seen: date, isGone: false })
  const { seen } = last

  const now = useMemo(() => {
    if (!seen) return null
    const content = seriesContentOf({ personalEvents, dateMarks, tasks })
    const find = last.isGone ? findAgain : findShown
    const shown = find(content, seen, browserClock)
    return {
      seen: shown ? seenOf(shown) : seen,
      isGone: shown === null,
      isOnlyThisDate: (time: EventTime) => {
        if (!shown) return false
        const saved = { ...initial, ...time }
        const question = questionOfSeriesEdit({
          open: openOf(shown),
          edit: { do: "change", form: { opened: initial, saved } },
          content,
          clock: browserClock.clock,
        })
        return question?.ask === "nothing" && question.sentence !== null
      },
    }
  }, [seen, last.isGone, initial, personalEvents, dateMarks, tasks])

  if (
    now &&
    seen &&
    (now.isGone !== last.isGone || !isSameLook(now.seen, seen))
  )
    setLast({ seen: now.seen, isGone: now.isGone })
  return now
}

/** Adds an event of the student's own, or changes one. */
export function PersonalEventEditor({
  form,
  selection,
  onClose,
  onPlaced,
}: PersonalEventEditorProps) {
  const { open, eventId, initial, session } = form
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const isRemoved = useWorkspaceStore(
    (state) =>
      eventId !== null &&
      !state.personalEvents.some(({ id }) => id === eventId),
  )
  const shown = useDateOfForm(form)
  const seen = shown?.seen ?? null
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
    seen,
    selection,
    onSaved: finish,
  })

  const save = async (values: EventFormValues) => {
    if (!open) return
    if (eventId === null || gone) return add(values)
    const changes = changedEventFields(values, initial)
    if (Object.keys(changes).length === 0) return onClose()
    if (seen)
      return series.start({
        ...seen,
        edit: { do: "change", form: { opened: initial, saved: values } },
      })
    const saved = await workspaceActions.changePersonalEvent(eventId, changes)
    if (!saved) return
    // Another tab removed it before this one heard of it.
    if (!saved.value) return add(values)
    if (!changes.time) return finish(t("personalEvents.changed"), saved.undo)
    const [from, to] = [initial, changes.time].map(({ startsAt }) =>
      onceAt(eventId, startsAt),
    ) as [SeenDate, SeenDate]
    selection.follow(to, from)
    onPlaced(to.shownAt)
    finish(t("personalEvents.changed"), async () => {
      await saved.undo()
      selection.goBack(to, from)
    })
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
