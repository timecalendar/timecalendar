import {
  type EventFormValues,
  type EventTime,
  type FormClock,
  type FormTime,
  intlClock,
  isOfSeries,
  onDayOf,
  openFormTime,
  timeOnForm,
  withEndPicked,
  withStartPicked,
} from "@timecalendar/client-core/events"
import { useMemo, useState } from "react"

import { dayKeyToDate } from "@/features/calendar/data"
import { type DateOfForm, toSeenDate } from "@/features/personal-events/data"

import type { UpdateEventFormValue } from "./personal-event-fields"

interface FormValues {
  values: EventFormValues
  /** The start and the end alone: the same object while a text is typed. */
  time: EventTime
  /** What the form opened with, on the day where its date is now. */
  initial: EventFormValues
  /** The same on the day that another one was typed over. */
  opened: EventFormValues
  update: UpdateEventFormValue
}

/** What the form opened with, on the day of this moment. */
const onDay = (
  first: EventFormValues,
  isDated: boolean,
  moment: Date,
  formClock: FormClock,
): EventFormValues => (isDated ? onDayOf(first, moment, formClock) : first)

/**
 * What the form holds. Its date can go to another day while it is open: what nobody typed
 * goes there with it, by the rules of `client-core`. An event that shows once does not move
 * its form. The memos are written out, as in `use-form-repeat.ts`: its reader must get the
 * same moments and the same `opened` while a text is typed, also without the compiler.
 */
export function useFormValues(
  first: EventFormValues,
  shown: DateOfForm | null,
  zone: string,
): FormValues {
  const [texts, setTexts] = useState(first)
  const [form, setForm] = useState<FormTime>(() =>
    openFormTime({ startsAt: first.startsAt, endsAt: first.endsAt }),
  )
  const isDated = shown !== null && isOfSeries(toSeenDate(shown.date))
  const eventStart = (isDated ? shown.date : first).startsAt.getTime()
  const { replacedDay } = form

  const time = useMemo(
    () => timeOnForm(form, new Date(eventStart), { zone, clock: intlClock }),
    [form, eventStart, zone],
  )
  const initial = useMemo(() => {
    const formClock = { zone, clock: intlClock }
    return onDay(first, isDated, new Date(eventStart), formClock)
  }, [first, isDated, eventStart, zone])
  const opened = useMemo(() => {
    if (replacedDay === null) return initial
    const formClock = { zone, clock: intlClock }
    return onDay(first, isDated, dayKeyToDate(replacedDay, zone), formClock)
  }, [replacedDay, initial, first, isDated, zone])

  const update: UpdateEventFormValue = (key, value) => {
    if (key !== "startsAt" && key !== "endsAt")
      return setTexts((previous) => ({ ...previous, [key]: value }))
    const pick = key === "startsAt" ? withStartPicked : withEndPicked
    const formClock = { zone, clock: intlClock }
    setForm((previous) =>
      pick(previous, value as Date, new Date(eventStart), formClock),
    )
  }
  return { values: { ...texts, ...time }, time, initial, opened, update }
}
