import {
  eventFormValuesOf,
  newEventFormValues,
  type EventFormValues,
} from "@timecalendar/client-core/events"
import { useState } from "react"
import { useWorkspaceStore } from "../store/calendarStore"
import { eventFieldsOfRow, newEventStart } from "./personalEvents"

export type PersonalEventFormState = {
  open: boolean
  /** The event being changed; null for a new one. */
  eventId: string | null
  /** What the form opened with: the event can change behind it. */
  initial: EventFormValues
  /** Remounts the form each time it opens. */
  session: number
}

/** The form of the student's own events: closed, for a new one or for one. */
export function usePersonalEventForm() {
  const [form, setForm] = useState<PersonalEventFormState | null>(null)

  const show = (eventId: string | null, initial: EventFormValues) =>
    setForm((current) => ({
      open: true,
      eventId,
      initial,
      session: (current?.session ?? 0) + 1,
    }))

  return {
    form,
    openNew: (day: Date) => {
      show(null, newEventFormValues(newEventStart(day, new Date())))
    },
    openEdit: (eventId: string) => {
      const row = useWorkspaceStore
        .getState()
        .personalEvents.find(({ id }) => id === eventId)
      if (row) show(eventId, eventFormValuesOf(eventFieldsOfRow(row)))
    },
    close: () =>
      setForm((current) => (current ? { ...current, open: false } : null)),
  }
}

export type PersonalEventFormControls = ReturnType<typeof usePersonalEventForm>
