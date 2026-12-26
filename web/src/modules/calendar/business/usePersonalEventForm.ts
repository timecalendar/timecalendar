import {
  dateFormValuesOf,
  type EventFormValues,
  eventFormValuesOf,
  findShown,
  newEventFormValues,
  type SeenDate,
  seenOf,
} from "@timecalendar/client-core/events"
import { useState } from "react"
import { useWorkspaceStore } from "../store/calendarStore"
import { seriesContentOf } from "../store/seriesEdits"
import type { WorkspaceEvent } from "../types"
import { browserClock } from "./dateHelpers"
import { eventFieldsOfRow, newEventStart, seenDateOf } from "./personalEvents"
import { isInSeries } from "./repeats"

export type PersonalEventFormState = {
  open: boolean
  /** The event being changed; null for a new one. */
  eventId: string | null
  /** The date being changed, for an event that repeats or that left a series. */
  date: SeenDate | null
  /** What the form opened with: the event can change behind it. */
  initial: EventFormValues
  /** Remounts the form each time it opens. */
  session: number
}

/** The form of the student's own events: closed, for a new one or for one. */
export function usePersonalEventForm() {
  const [form, setForm] = useState<PersonalEventFormState | null>(null)

  const show = (
    eventId: string | null,
    initial: EventFormValues,
    date: SeenDate | null = null,
  ) =>
    setForm((current) => ({
      open: true,
      eventId,
      date,
      initial,
      session: (current?.session ?? 0) + 1,
    }))

  return {
    form,
    openNew: (day: Date) => {
      show(null, newEventFormValues(newEventStart(day, new Date())))
    },
    openEdit: (event: WorkspaceEvent) => {
      const { personalId: id } = event
      const state = useWorkspaceStore.getState()
      const row = state.personalEvents.find((one) => one.id === id)
      if (!row) return
      if (!isInSeries(row) && event.day === undefined)
        return show(row.id, eventFormValuesOf(eventFieldsOfRow(row)))
      const seen = seenDateOf(row.id, event)
      const shown = findShown(seriesContentOf(state), seen, browserClock)
      if (shown) show(shown.event.id, dateFormValuesOf(shown), seenOf(shown))
    },
    close: () =>
      setForm((current) => (current ? { ...current, open: false } : null)),
  }
}

export type PersonalEventFormControls = ReturnType<typeof usePersonalEventForm>
