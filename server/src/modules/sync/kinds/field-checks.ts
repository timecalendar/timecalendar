import {
  cleanClassId,
  cleanClassText,
  cleanText,
  isUsableId,
  lengthOf,
  readInstant,
} from "modules/sync/kinds/clean-text"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"

/** The value to store, or why it is refused. */
export type Checked =
  | { value: unknown; reason?: undefined }
  | { reason: "invalid" | "too_long" }

/** Decides one value. It never throws, whatever a device sends. */
export type FieldCheck = (value: unknown) => Checked

const INVALID: Checked = { reason: "invalid" }

export const only =
  (isValid: (value: unknown) => boolean): FieldCheck =>
  (value) =>
    isValid(value) ? { value } : INVALID

/** Null clears the field. Without this, null is refused. */
export const orNull =
  (check: FieldCheck): FieldCheck =>
  (value) =>
    value === null ? { value } : check(value)

export const text =
  (limit: number, clean = cleanText): FieldCheck =>
  (value) => {
    if (typeof value !== "string") return INVALID
    const cleaned = clean(value)
    return lengthOf(cleaned) > limit
      ? { reason: "too_long" }
      : { value: cleaned }
  }

export const yesOrNo = only((value) => value === "yes" || value === "no")

export const trueOrFalse = only((value) => typeof value === "boolean")

export const color = only(
  (value) => typeof value === "string" && /^#[\dA-F]{6}$/iu.test(value),
)

const instant = only((value) => readInstant(value) !== null)

const id = only(isUsableId)

const classId: FieldCheck = (value) => {
  const cleaned = cleanClassId(value)
  return cleaned ? { value: cleaned } : INVALID
}

/** The place of a task: digits and letters, compared byte by byte. */
export const position: FieldCheck = (value) =>
  typeof value === "string" && /^[\dA-Za-z]+$/u.test(value)
    ? text(SYNC_LIMITS.texts.task.position)(value)
    : INVALID

/** An object with these parts, all needed. A part it does not know is dropped. */
const object =
  (parts: Record<string, FieldCheck>): FieldCheck =>
  (value) => {
    if (typeof value !== "object" || value === null) return INVALID
    const checked = Object.entries(parts).map(
      ([name, check]) => [name, check(value[name])] as const,
    )
    const reasons = checked.map(([, { reason }]) => reason)
    if (reasons.includes("invalid")) return INVALID
    if (reasons.includes("too_long")) return { reason: "too_long" }
    return {
      value: Object.fromEntries(
        checked.map(([name, one]) => [name, "value" in one && one.value]),
      ),
    }
  }

/**
 * An event that ends before it starts is accepted: the phone may already hold
 * one, and refusing it would keep it out of the account for good.
 */
export const eventTime = object({ startsAt: instant, endsAt: instant })

const { title, titleKey, location } = SYNC_LIMITS.texts.classCopy

export const classCopy = object({
  uid: classId,
  title: text(title, cleanClassText),
  titleKey: text(titleKey, cleanClassText),
  start: instant,
  end: orNull(instant),
  location: orNull(text(location, cleanClassText)),
  calendarId: orNull(id),
  hadTwin: trueOrFalse,
})

const OWNERS: Record<string, FieldCheck> = {
  class: object({ class: classCopy }),
  personalEvent: object({ personalEvent: id }),
  classId: object({ classId }),
}

export const taskOwner: FieldCheck = (value) => {
  if (typeof value !== "object" || value === null) return INVALID
  const names = Object.keys(OWNERS).filter((name) => name in value)
  return names.length === 1 ? OWNERS[names[0]](value) : INVALID
}
