import { cleanText } from "../subjects"

// The form of a personal event: what it starts with, what it accepts, and what
// it saves. A moment is a Date, so no rule depends on a time zone.

export type EventFormValues = {
  title: string
  startsAt: Date
  endsAt: Date
  color: string
  location: string
  description: string
}

/** What is saved, with the names of the account. Null: nothing typed. */
export type EventFields = {
  title: string
  color: string
  /** One field: a start never goes with the end of another edit. */
  time: { startsAt: Date; endsAt: Date }
  location: string | null
  description: string | null
}

export type EventFormErrors = {
  title?: "titleRequired"
  /** The event must end after it starts, not at the same time. */
  range?: "endBeforeStart"
}

/** Empty when the event can be saved. */
export function validateEventForm(values: EventFormValues): EventFormErrors {
  const errors: EventFormErrors = {}
  if (values.title.trim() === "") errors.title = "titleRequired"
  // Written so that a date that is not one is refused.
  if (!(values.endsAt.getTime() > values.startsAt.getTime()))
    errors.range = "endBeforeStart"
  return errors
}

// No text is cut: the phone accepts any length.
const clean = (text: string) => cleanText(text, Number.POSITIVE_INFINITY)

/** Whether both are saved as the same text. */
export const isSavedAs = (text: string, other: string): boolean =>
  clean(text) === clean(other)

/** What a valid form saves. */
export const eventFieldsOf = (values: EventFormValues): EventFields => ({
  title: clean(values.title) ?? "",
  color: values.color,
  time: { startsAt: values.startsAt, endsAt: values.endsAt },
  location: clean(values.location) ?? null,
  description: clean(values.description) ?? null,
})

const isSameTime = (a: EventFormValues, b: EventFormValues) =>
  a.startsAt.getTime() === b.startsAt.getTime() &&
  a.endsAt.getTime() === b.endsAt.getTime()

/** Whether the student typed something that closing the form would lose. */
export const isEventFormDirty = (
  values: EventFormValues,
  initial: EventFormValues,
): boolean =>
  !isSameTime(values, initial) ||
  (["title", "color", "location", "description"] as const).some(
    (field) => values[field] !== initial[field],
  )

/**
 * The fields to save for an event that exists: only those that the student
 * changed since the form opened, so an edit made elsewhere meanwhile stays.
 */
export function changedEventFields(
  values: EventFormValues,
  initial: EventFormValues,
): Partial<EventFields> {
  const next = eventFieldsOf(values)
  const before = eventFieldsOf(initial)
  return {
    ...(next.title === before.title ? {} : { title: next.title }),
    ...(next.color === before.color ? {} : { color: next.color }),
    ...(isSameTime(values, initial) ? {} : { time: next.time }),
    ...(next.location === before.location ? {} : { location: next.location }),
    ...(next.description === before.description
      ? {}
      : { description: next.description }),
  }
}

/**
 * What a form that followed its event saves: what the student typed over what was there,
 * and nothing when the event already has all that they typed.
 */
export function changesToSave(
  values: EventFormValues,
  { known, opened }: Record<"known" | "opened", EventFormValues>,
): Partial<EventFields> {
  const typed = changedEventFields(values, opened)
  const missing = changedEventFields(values, known)
  return Object.keys(typed).some((field) => field in missing) ? typed : {}
}
