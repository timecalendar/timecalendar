/** @jest-environment ./jest/node-environment.js */
import fs from "node:fs"
import path from "node:path"

import {
  WATCH_DOCUMENT_VERSION,
  type WatchAllDayEventV1,
  type WatchDocumentV1,
  type WatchEventV1,
} from "@/features/watch/data"

// The Swift tests say what the watch shows for these documents. This one says that the
// iPhone could have sent them.

const FOLDER = path.join(__dirname, "examples")
const EXAMPLES = fs.readdirSync(FOLDER).map((file) => {
  const text = fs.readFileSync(path.join(FOLDER, file), "utf8")
  const { document } = JSON.parse(text) as { document: WatchDocumentV1 }
  return { file, document }
})

type Guard<T> = (value: unknown) => value is T
/** One guard for each field. TypeScript refuses one that is forgotten or of another type. */
type Guards<T> = { [Field in keyof T]-?: Guard<T[Field]> }

/** The fields that are missing, unknown, or not of their type. */
const wrongFields = <T>(guards: Guards<T>, value: object) => {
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
const EVENT: Guards<WatchEventV1> = {
  ...COMMON,
  startsAt: isInstant,
  endsAt: isInstant,
}
const ALL_DAY: Guards<WatchAllDayEventV1> = {
  ...COMMON,
  firstDay: isDay,
  dayAfterLast: isDay,
}
const DOCUMENT: Guards<WatchDocumentV1> = {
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

it("finds the examples", () => {
  expect(EXAMPLES.length).toBeGreaterThanOrEqual(9)
})

it.each([
  ["a number as text", { tasksLeft: "2" }],
  ["a boolean as text", { isExam: "false" }],
  ["a teacher without a list", { teachers: "Mme Exemple" }],
  ["no text and no null", { title: undefined }],
  ["a field of another version", { note: "" }],
])("notices %s in an event", (_, change) => {
  const document = EXAMPLES.find(
    ({ file }) => file === "overlaps.json",
  )!.document
  const events = document.events.map((event) => ({ ...event, ...change }))
  expect(wrongFields(EVENT, events[0]!)).toEqual(Object.keys(change))
  expect(wrongFields(DOCUMENT, { ...document, events })).toEqual(["events"])
})

describe.each(EXAMPLES)("$file", ({ document }) => {
  const { events, allDay } = document

  it("has the fields of the version with their types, and no other", () => {
    // The events first: they say which field is wrong.
    expect(events.map((event) => wrongFields(EVENT, event))).toEqual(
      events.map(() => []),
    )
    expect(allDay.map((event) => wrongFields(ALL_DAY, event))).toEqual(
      allDay.map(() => []),
    )
    expect(wrongFields(DOCUMENT, document)).toEqual([])
  })

  it("has sorted events with hours, shorter than 24 hours, before its end", () => {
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
  })
})
