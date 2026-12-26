import {
  dateFormValuesOf,
  type EventFormValues,
  findShown,
  newEventFormValues,
  type SeenDate,
  seenOf,
} from "@timecalendar/client-core/events"
import { useState } from "react"
import { askForNews } from "../store/accountNews"
import { useWorkspaceStore } from "../store/calendarStore"
import { seriesContentOf } from "../store/seriesEdits"
import type { WorkspaceEvent } from "../types"
import { browserClock } from "./dateHelpers"
import { newEventStart, seenDateOf } from "./personalEvents"

export type PersonalEventFormState = {
  open: boolean
  /** The event being changed, as the student saw it. Null for a new one. */
  seen: SeenDate | null
  /** What the form opened with: the event can change behind it. */
  initial: EventFormValues
  /** Remounts the form each time it opens. */
  session: number
}

/** The form of the student's own events: closed, for a new one or for one. */
export function usePersonalEventForm() {
  const [form, setForm] = useState<PersonalEventFormState | null>(null)

  const show = (seen: SeenDate | null, initial: EventFormValues) =>
    setForm((current) => ({
      open: true,
      seen,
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
      if (id === undefined) return
      const content = seriesContentOf(useWorkspaceStore.getState())
      const shown = findShown(content, seenDateOf(id, event), browserClock)
      if (!shown) return
      show(seenOf(shown), dateFormValuesOf(shown))
      askForNews()
    },
    close: () =>
      setForm((current) => (current ? { ...current, open: false } : null)),
  }
}

export type PersonalEventFormControls = ReturnType<typeof usePersonalEventForm>
