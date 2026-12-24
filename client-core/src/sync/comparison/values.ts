import {
  type Fields,
  isKnownKind,
  type Json,
  KINDS,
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

/** An absent field was never set. A null one was cleared, and is there. */
export const has = (fields: Fields | undefined, name: string) =>
  fields !== undefined && Object.hasOwn(fields, name)

const isObject = (value: unknown): value is { readonly [name: string]: Json } =>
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

const readTime = (value: Json | undefined) =>
  typeof value === "string" ? Date.parse(value) : Number.NaN

const isSameInstant = (a: Json | undefined, b: Json | undefined) =>
  a === b || readTime(a) === readTime(b)

/**
 * The same value for a student: a colour in capitals or not, an instant with or
 * without milliseconds, an accent stored in one or two characters.
 */
export function isSame(field: string, a: Json, b: Json): boolean {
  if (typeof a === "string" && typeof b === "string") {
    if (a === b) return true
    return field === "color"
      ? a.toUpperCase() === b.toUpperCase()
      : a.normalize("NFC") === b.normalize("NFC")
  }
  if (field === "time" && isObject(a) && isObject(b))
    return (
      isSameInstant(a["startsAt"], b["startsAt"]) &&
      isSameInstant(a["endsAt"], b["endsAt"])
    )
  return isIdentical(a, b)
}

/** What the school or the app writes, never the student. */
const NOT_TYPED = new Set(["rawTitle", "class", "position"])

export const isTypedField = (field: string) => !NOT_TYPED.has(field)

/** Something a student would miss: a cleared or unticked field is not. */
export const isTyped = (field: string, value: Json | undefined) =>
  isTypedField(field) &&
  value !== undefined &&
  value !== null &&
  value !== "" &&
  value !== false

export const hasTyped = (fields: Fields) =>
  Object.entries(fields).some(([name, value]) => isTyped(name, value))

export const textOf = (value: Json | undefined) =>
  typeof value === "string" ? value : ""

/** The personal event a task belongs to, null for a task of a class. */
export function getEventOf(kind: string, fields: Fields | undefined) {
  const owner = kind === "task" ? fields?.["owner"] : undefined
  if (!isObject(owner)) return null
  const event = owner["personalEvent"]
  return typeof event === "string" ? event : null
}
