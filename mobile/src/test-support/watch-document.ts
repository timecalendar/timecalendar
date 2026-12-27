import {
  WATCH_DOCUMENT_VERSION,
  type WatchAllDayEventV1,
  type WatchDocumentV1,
  type WatchEventV1,
} from "@/features/watch/data/document"

// What a document of version 1 must be, for the examples of `watch/contract` and for the
// documents that the app builds.

type Guard<T> = (value: unknown) => value is T
/** One guard for each field. TypeScript refuses one that is forgotten or of another type. */
type Guards<T> = { [Field in keyof T]-?: Guard<T[Field]> }

/** The fields that are missing, unknown, or not of their type. */
export const wrongFields = <T>(guards: Guards<T>, value: object) => {
  const byName = new Map<string, Guard<unknown>>(Object.entries(guards))
  const fields = new Map<string, unknown>(Object.entries(value))
  return [...new Set([...byName.keys(), ...fields.keys()])].filter(
    (name) => !fields.has(name) || !byName.get(name)?.(fields.get(name)),
  )
}

const written =
  (format: RegExp): Guard<string> =>
  (value): value is string =>
    typeof value === "string" && format.test(value)
const isText = written(/^/)
const isInstant = written(
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?(Z|[+-]\d\d:\d\d)$/,
)
const isDay = written(/^\d{4}-\d\d-\d\d$/)
const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0
const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean"
const orNull =
  <T>(guard: Guard<T>): Guard<T | null> =>
  (value): value is T | null =>
    value === null || guard(value)
const listOf =
  <T>(guard: Guard<T>): Guard<T[]> =>
  (value): value is T[] =>
    Array.isArray(value) && value.every(guard)
const oneOf =
  <T>(...values: T[]): Guard<T> =>
  (value): value is T =>
    values.some((known) => known === value)
const shape =
  <T>(guards: Guards<T>): Guard<T> =>
  (value): value is T =>
    typeof value === "object" &&
    value !== null &&
    wrongFields(guards, value).length === 0

const COMMON = {
  uid: isText,
  title: orNull(isText),
  location: orNull(isText),
  color: written(/^#[0-9A-F]{6}$/),
  isExam: isBoolean,
  teachers: listOf(isText),
  tasksLeft: isCount,
}
export const EVENT: Guards<WatchEventV1> = {
  ...COMMON,
  startsAt: isInstant,
  endsAt: isInstant,
}
export const ALL_DAY: Guards<WatchAllDayEventV1> = {
  ...COMMON,
  firstDay: isDay,
  dayAfterLast: isDay,
}
export const DOCUMENT: Guards<WatchDocumentV1> = {
  version: oneOf(WATCH_DOCUMENT_VERSION),
  revision: isCount,
  locale: oneOf("fr", "en"),
  timeZone: isText,
  state: oneOf("ready", "empty"),
  through: isInstant,
  refreshedAt: orNull(isInstant),
  events: listOf(shape(EVENT)),
  allDay: listOf(shape(ALL_DAY)),
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The types and the order of a document. Call it inside a test. */
export function expectWatchDocument(document: WatchDocumentV1): void {
  const { events, allDay } = document
  // The events first: they say which field is wrong.
  expect(events.map((event) => wrongFields(EVENT, event))).toEqual(
    events.map(() => []),
  )
  expect(allDay.map((event) => wrongFields(ALL_DAY, event))).toEqual(
    allDay.map(() => []),
  )
  expect(wrongFields(DOCUMENT, document)).toEqual([])

  const starts = events.map(({ startsAt }) => Date.parse(startsAt))
  expect(starts).toEqual([...starts].sort((a, b) => a - b))
  for (const { startsAt, endsAt } of events) {
    // It can end before it begins: the iPhone sends the mistakes of a school too.
    expect(Date.parse(endsAt) - Date.parse(startsAt)).toBeLessThan(DAY_MS)
    // One of its two days is enough: the other one can be the mistake.
    const first = Math.min(Date.parse(startsAt), Date.parse(endsAt))
    expect(first).toBeLessThan(Date.parse(document.through))
  }
  const uids = [...events, ...allDay].map(({ uid }) => uid)
  expect(new Set(uids).size).toBe(uids.length)
}
