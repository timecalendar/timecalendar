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

/** Every field of a type, so that a new one is added to the examples. */
const fieldsOf = <T>(fields: Record<keyof T, true>) =>
  Object.keys(fields).sort()

const EVENT = {
  uid: true,
  title: true,
  location: true,
  color: true,
  isExam: true,
  teachers: true,
  tasksLeft: true,
} as const
const DOCUMENT_FIELDS = fieldsOf<WatchDocumentV1>({
  version: true,
  revision: true,
  locale: true,
  timeZone: true,
  state: true,
  through: true,
  refreshedAt: true,
  events: true,
  allDay: true,
})
const EVENT_FIELDS = fieldsOf<WatchEventV1>({
  ...EVENT,
  startsAt: true,
  endsAt: true,
})
const ALL_DAY_FIELDS = fieldsOf<WatchAllDayEventV1>({
  ...EVENT,
  firstDay: true,
  dayAfterLast: true,
})

const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?(Z|[+-]\d\d:\d\d)$/
const DAY_MS = 24 * 60 * 60 * 1000

it("finds the examples", () => {
  expect(EXAMPLES.length).toBeGreaterThanOrEqual(9)
})

describe.each(EXAMPLES)("$file", ({ document }) => {
  const { events, allDay } = document

  it("has the fields of the version, and no other", () => {
    expect(document.version).toBe(WATCH_DOCUMENT_VERSION)
    expect(Object.keys(document).sort()).toEqual(DOCUMENT_FIELDS)
    for (const event of events)
      expect(Object.keys(event).sort()).toEqual(EVENT_FIELDS)
    for (const event of allDay)
      expect(Object.keys(event).sort()).toEqual(ALL_DAY_FIELDS)
  })

  it("has instants, days and colours that are written as agreed", () => {
    for (const instant of [
      document.through,
      ...(document.refreshedAt === null ? [] : [document.refreshedAt]),
      ...events.flatMap(({ startsAt, endsAt }) => [startsAt, endsAt]),
    ])
      expect(instant).toMatch(INSTANT)
    for (const { firstDay, dayAfterLast } of allDay) {
      expect([firstDay, dayAfterLast]).toEqual([
        expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
        expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      ])
      expect(firstDay < dayAfterLast).toBe(true)
    }
    for (const { color } of [...events, ...allDay])
      expect(color).toMatch(/^#[0-9A-F]{6}$/)
  })

  it("has sorted events with hours, shorter than 24 hours, before its end", () => {
    const starts = events.map(({ startsAt }) => Date.parse(startsAt))
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    for (const { startsAt, endsAt } of events) {
      const length = Date.parse(endsAt) - Date.parse(startsAt)
      expect(length).toBeGreaterThan(0)
      expect(length).toBeLessThan(DAY_MS)
      expect(Date.parse(startsAt)).toBeLessThan(Date.parse(document.through))
    }
    const uids = [...events, ...allDay].map(({ uid }) => uid)
    expect(new Set(uids).size).toBe(uids.length)
  })
})
