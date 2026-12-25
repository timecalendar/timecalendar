import {
  type Fields,
  isKnownKind,
  type Json,
  KINDS,
  type LocalRecord,
  type RecordRef,
} from "../contract"

/** A kind never holds a line break, so two items never share a key. */
export const keyOf = ({ kind, record }: RecordRef) => `${kind}\n${record}`

/** The fields this version understands: the only ones it sends by itself. */
export const knownFieldsOf = (kind: string): readonly string[] =>
  isKnownKind(kind) ? KINDS[kind].fields : []

export const requiredFieldsOf = (kind: string): readonly string[] =>
  isKnownKind(kind) ? KINDS[kind].required : []

/** Empty for a kind whose deletion offers nothing back. */
export const textsOf = (kind: string): readonly string[] =>
  isKnownKind(kind) ? KINDS[kind].offeredBack : []

/** What a newer version wrote, and this one keeps. Only its update can send it. */
export const getUnknownNames = ({
  kind,
  fields,
}: LocalRecord): readonly string[] => {
  const known = knownFieldsOf(kind)
  return Object.keys(fields).filter((name) => !known.includes(name))
}

/**
 * Whether a deletion offers this field back: a text, or one that this version does not
 * know, because it cannot say that nobody would miss it. Never for a kind without texts:
 * a calendar, for example, would come back without its link.
 */
export const isOfferedField = (kind: string, name: string): boolean => {
  const texts = textsOf(kind)
  return (
    texts.length > 0 &&
    (texts.includes(name) || !knownFieldsOf(kind).includes(name))
  )
}

/** An absent field was never set. A null one was cleared, and is there. */
export const has = (fields: Fields | undefined, name: string) =>
  fields !== undefined && Object.hasOwn(fields, name)

export const isObject = (
  value: unknown,
): value is { readonly [name: string]: Json } =>
  typeof value === "object" && value !== null

/** The same JSON, whatever the order of its names. */
export function isIdentical(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!isObject(a) || !isObject(b)) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const names = Object.keys(a)
  return (
    names.length === Object.keys(b).length &&
    names.every(
      (name) => Object.hasOwn(b, name) && isIdentical(a[name], b[name]),
    )
  )
}

function toInstant(value: Json | undefined): Json {
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN
  return Number.isNaN(time) ? (value ?? null) : time
}

/**
 * One form for all that is the same value for a student: a colour in capitals or
 * not, an instant with or without milliseconds, an accent stored in one or two
 * characters.
 */
export function toNormal(field: string, value: Json): Json {
  if (typeof value === "string")
    return field === "color" ? value.toUpperCase() : value.normalize("NFC")
  if (field === "time" && isObject(value))
    return {
      startsAt: toInstant(value["startsAt"]),
      endsAt: toInstant(value["endsAt"]),
    }
  return value
}

/** The names of an object in a fixed order: the server gives them in another one. */
export function toOrdered(value: Json): Json {
  if (!isObject(value)) return value
  if (Array.isArray(value)) return value.map(toOrdered)
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, part]) => [name, toOrdered(part)]),
  )
}

/** The same value for a student. */
export const isSame = (field: string, a: Json, b: Json): boolean =>
  a === b || isIdentical(toNormal(field, a), toNormal(field, b))

/** The copy of a class, and the date of a mark. */
export const isWrittenOnce = (field: string) =>
  field === "class" || field === "date"

/** What the school or the app writes, never the student. */
const NOT_TYPED = new Set(["rawTitle", "class", "position", "date", "partOf"])

export const isTypedField = (field: string) => !NOT_TYPED.has(field)

/**
 * Nobody reads `partOf`, but the calendar shows other dates without it. So the student
 * is told when the one of this device is not kept.
 */
export const isSaidField = (field: string) =>
  isTypedField(field) || field === "partOf"

/** Something a student would miss: a cleared or unticked field is not. */
export const isTyped = (field: string, value: Json | undefined) =>
  isTypedField(field) &&
  value !== undefined &&
  value !== null &&
  value !== "" &&
  value !== false

export const hasTyped = (fields: Fields) =>
  Object.entries(fields).some(([name, value]) => isTyped(name, value))

/**
 * A value that this version cannot read, so nor can it say that nobody would miss it.
 * A cleared one says nothing.
 */
export const isUnknownValue = (kind: string, field: string, value: Json) =>
  value !== null && !knownFieldsOf(kind).includes(field)

export const holdsUnknown = ({ kind, fields }: LocalRecord) =>
  Object.entries(fields).some(([name, value]) =>
    isUnknownValue(kind, name, value),
  )

export const textOf = (value: Json | undefined) =>
  typeof value === "string" ? value : ""

/** The personal event a task belongs to, null for a task of a class. */
export function getEventOf(kind: string, fields: Fields | undefined) {
  const owner = kind === "task" ? fields?.["owner"] : undefined
  if (!isObject(owner)) return null
  const event = owner["personalEvent"]
  return typeof event === "string" ? event : null
}
