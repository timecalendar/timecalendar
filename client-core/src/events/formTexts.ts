import { type EventFormValues, isSavedAs } from "./form"
import type { EventTime } from "./seriesEdit"

// The other fields of an open form follow its event too: what nobody typed is what the event
// has now. A field where the student is waits until they leave it.

/** A colour is one of them. */
export type FormTexts = Omit<EventFormValues, keyof EventTime>

const TEXTS = ["title", "color", "location", "description"] as const

/** What the student typed, with what the event had there: the text that it was typed over. */
export type TypedTexts = {
  [K in keyof FormTexts]?: { text: string; over: string }
}

const textsWith = (
  part: "text" | "over",
  typed: TypedTexts,
  known: FormTexts,
): FormTexts => {
  const of = (field: keyof FormTexts) => typed[field]?.[part] ?? known[field]
  return {
    title: of("title"),
    color: of("color"),
    location: of("location"),
    description: of("description"),
  }
}

/** What the form shows, with what it knows of its event. */
export const textsOnForm = (typed: TypedTexts, known: FormTexts) =>
  textsWith("text", typed, known)

/**
 * What the event has, and what the student typed over where they did. A text that the event
 * gets too for a while still looks typed: it can change again before the student answers.
 */
export const textsTypedOver = (typed: TypedTexts, known: FormTexts) =>
  textsWith("over", typed, known)

/** Typed back to what the event has, a text is not typed any more. */
export function withTextTyped(
  typed: TypedTexts,
  field: keyof FormTexts,
  text: string,
  known: FormTexts,
): TypedTexts {
  const next = { ...typed }
  const has = known[field]
  const { text: last, over } = typed[field] ?? { text: has, over: has }
  // Spaces that are not saved change nothing. The first text, typed back once the event
  // has another one, is typed over that one.
  const isTypedBack = !isSavedAs(text, last) && isSavedAs(text, over)
  if (text === has) delete next[field]
  else next[field] = { text, over: isTypedBack ? has : over }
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
