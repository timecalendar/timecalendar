import {
  type EventFormValues,
  type EventTime,
  type FormTime,
  type HeldFields,
  intlClock,
  knownOf,
  openFormTime,
  textsOnForm,
  timeOnForm,
  timeTypedOver,
  type TypedTexts,
  withEndPicked,
  withFieldsHeld,
  withFieldsLeft,
  withStartPicked,
  withTextTyped,
} from "@timecalendar/client-core/events"
import { useMemo, useState } from "react"

import type { DateOfForm } from "@/features/personal-events/data"

import type {
  StudentOnField,
  UpdateEventFormValue,
} from "./personal-event-fields"

interface FormValues {
  values: EventFormValues
  /** The start and the end alone: the same object while a text is typed. */
  time: EventTime
  /** What the form knows of its event. */
  known: EventFormValues
  /** The same on the day that another one was typed over. */
  opened: EventFormValues
  update: UpdateEventFormValue
  /** Hears where the student is. */
  student: StudentOnField
}

/**
 * What the form holds. Another device can change the event while it is open: what nobody
 * typed is what the event has now, by the rules of `client-core`, and a field where the
 * student is waits until they leave it. The memos are written out, as in
 * `use-form-repeat.ts`: its reader must get the same moments and the same `opened` while a
 * text is typed, also without the compiler.
 */
export function useFormValues(
  first: EventFormValues,
  shown: DateOfForm | null,
  zone: string,
): FormValues {
  const now = shown?.values ?? first
  const [typed, setTyped] = useState<TypedTexts>({})
  const [held, setHeld] = useState<HeldFields>({})
  const [form, setForm] = useState<FormTime>(() =>
    openFormTime({ startsAt: first.startsAt, endsAt: first.endsAt }),
  )
  const { title, color, location, description, ...moments } = knownOf(now, held)
  const startsAt = moments.startsAt.getTime()
  const endsAt = moments.endsAt.getTime()

  const eventTime = useMemo(
    () => ({ startsAt: new Date(startsAt), endsAt: new Date(endsAt) }),
    [startsAt, endsAt],
  )
  const known = useMemo(
    () => ({ title, color, location, description, ...eventTime }),
    [title, color, location, description, eventTime],
  )
  const time = useMemo(
    () => timeOnForm(form, eventTime, { zone, clock: intlClock }),
    [form, eventTime, zone],
  )
  const openedTime = useMemo(
    () => timeTypedOver(form, eventTime, { zone, clock: intlClock }),
    [form, eventTime, zone],
  )
  const opened = useMemo(
    () => ({ ...known, ...openedTime }),
    [known, openedTime],
  )

  const update: UpdateEventFormValue = (key, value) => {
    if (key !== "startsAt" && key !== "endsAt")
      return setTyped((before) =>
        withTextTyped(before, key as keyof TypedTexts, value as string, known),
      )
    const pick = key === "startsAt" ? withStartPicked : withEndPicked
    const formClock = { zone, clock: intlClock }
    setForm((before) => pick(before, value as Date, eventTime, formClock))
  }
  const student: StudentOnField = {
    enter: (fields) => setHeld((before) => withFieldsHeld(before, fields, now)),
    leave: (fields) => setHeld((before) => withFieldsLeft(before, fields)),
  }
  const values = { ...textsOnForm(typed, known), ...time }
  return { values, time, known, opened, update, student }
}
