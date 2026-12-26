import type { EventFormValues } from "./form"
import type { EventTime } from "./seriesEdit"

// The other fields of an open form follow its event too: what nobody typed is what the event
// has now. A field where the student is waits until they leave it.

/** A colour is one of them. */
export type FormTexts = Omit<EventFormValues, keyof EventTime>

const TEXTS = ["title", "color", "location", "description"] as const

/** What the student typed over the event. */
export type TypedTexts = Partial<FormTexts>

/** What the form shows, with what it knows of its event. */
export function textsOnForm(typed: TypedTexts, known: FormTexts): FormTexts {
  const { title, color, location, description } = { ...known, ...typed }
  return { title, color, location, description }
}

/** Typed back to what the event has, a text is not typed any more. */
export function withTextTyped<K extends keyof FormTexts>(
  typed: TypedTexts,
  field: K,
  text: FormTexts[K],
  known: FormTexts,
): TypedTexts {
  const next = { ...typed, [field]: text }
  if (text === known[field]) delete next[field]
  return next
}

/** The texts that the form shows, and not yet `values`. */
export const textsToShow = (texts: FormTexts, values: FormTexts) =>
  TEXTS.filter((field) => texts[field] !== values[field])

/** What the event had when the student went into a field, for each one where they are. */
export type HeldFields = Partial<EventFormValues>

/** The fields that wait together: the start moves the end. */
export const TIME_FIELDS = ["startsAt", "endsAt"] as const

type Fields = readonly (keyof EventFormValues)[]

/** The student is in these fields: nothing changes under their hand. */
export const withFieldsHeld = (
  held: HeldFields,
  fields: Fields,
  now: EventFormValues,
): HeldFields =>
  fields.reduce<HeldFields>(
    (all, field) => ({ ...all, [field]: held[field] ?? now[field] }),
    held,
  )

export function withFieldsLeft(held: HeldFields, fields: Fields): HeldFields {
  const left = { ...held }
  for (const field of fields) delete left[field]
  return left
}

/** What the form knows of its event. */
export const knownOf = (
  now: EventFormValues,
  held: HeldFields,
): EventFormValues => ({ ...now, ...held })
