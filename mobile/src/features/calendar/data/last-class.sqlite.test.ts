/** @jest-environment ./jest/node-environment.js */

import { calendarEvents, db } from "@/db"
import {
  hideClass,
  hideSubject,
  startClassMarks,
} from "@/features/class-marks/data"
import { recordUnknownError } from "@/firebase"
import {
  clearAppDatabase,
  clientOf,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { classRow, insertCalendars } from "@/test-support/task-database"

import { readLastClassDay } from "./last-class"

// The last class on a real database, with the index that the phone has.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/firebase", () => ({
  recordError: jest.fn(),
  recordUnknownError: jest.fn(),
}))

const PARIS = "Europe/Paris"
let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  insertCalendars("cal-1", "cal-2")
  startClassMarks()
})

type Row = Parameters<typeof classRow>[0]
const at = (start: string, row: Partial<Row> = {}) =>
  classRow({ uid: start, start, end: start, ...row })
const save = (...rows: ReturnType<typeof classRow>[]) =>
  db.insert(calendarEvents).values(rows).run()

const ALGEBRA = "2026-12-11T09:00:00.000Z"
const LATER = "2026-12-18T09:00:00.000Z"

describe("the last class", () => {
  it("is the newest one, in any order", () => {
    save(at(ALGEBRA), at(LATER), at("2026-10-05T06:00:00.000Z"))
    expect(readLastClassDay(PARIS)).toBe("2026-12-18")
  })

  it("is on its day in the zone of the form", () => {
    save(at("2026-12-18T23:30:00.000Z"))
    expect(readLastClassDay(PARIS)).toBe("2026-12-19")
    expect(readLastClassDay("America/St_Johns")).toBe("2026-12-18")
  })

  it("is none without a class", () => {
    expect(readLastClassDay(PARIS)).toBeNull()
    expect(recordUnknownError).not.toHaveBeenCalled()
  })

  it.each([
    ["canceled", { fields: JSON.stringify({ canceled: true }) }],
    ["a whole day", { allDay: true, startsAt: "2026-12-18T00:00:00.000Z" }],
    ["of an unknown calendar", { userCalendarId: "cal-9" }],
  ])("is not one that is %s", (_, change) => {
    save(at(ALGEBRA), { ...at(LATER), endsAt: LATER, ...change })
    expect(readLastClassDay(PARIS)).toBe("2026-12-11")
  })

  it("is not one of a calendar that the student does not show", () => {
    save(at(ALGEBRA), at(LATER, { calendarId: "cal-2" }))
    expect(readLastClassDay(PARIS)).toBe("2026-12-18")
    clientOf(db).runSync(
      "UPDATE user_calendars SET visible = 0 WHERE id = 'cal-2'",
    )
    expect(readLastClassDay(PARIS)).toBe("2026-12-11")
  })

  it("is not one that the student hid, alone or with its subject", () => {
    save(
      at(ALGEBRA),
      at(LATER, { title: "Physique" }),
      at("2027-01-08T09:00:00.000Z", { title: "Chimie" }),
    )
    startClassMarks()
    hideClass("2027-01-08T09:00:00.000Z")
    expect(readLastClassDay(PARIS)).toBe("2026-12-18")
    hideSubject("Physique")
    expect(readLastClassDay(PARIS)).toBe("2026-12-11")
  })

  it("is found under any number of classes that do not count", () => {
    const canceled = { fields: JSON.stringify({ canceled: true }) }
    const day = Date.parse(LATER)
    save(
      at(ALGEBRA),
      ...Array.from({ length: 120 }, (_, index) => ({
        ...at(new Date(day + index * 60_000).toISOString()),
        ...canceled,
      })),
    )
    expect(readLastClassDay(PARIS)).toBe("2026-12-11")
    db.delete(calendarEvents).run()
    save({ ...at(LATER), ...canceled })
    expect(readLastClassDay(PARIS)).toBeNull()
  })

  it("is null when the database cannot be read, and says why", () => {
    const failure = jest.spyOn(db, "select").mockImplementation(() => {
      throw new Error("locked")
    })
    expect(readLastClassDay(PARIS)).toBeNull()
    expect(recordUnknownError).toHaveBeenCalledTimes(1)
    failure.mockRestore()
  })

  it.each([
    ["with many classes", "cal-1", "2027-01-04"],
    ["with a calendar that is hidden", "cal-2", "2026-08-31"],
  ])("comes from one read of a few rows %s", (_, calendarId, day) => {
    clientOf(db).runSync(
      "UPDATE user_calendars SET visible = 0 WHERE id = 'cal-2'",
    )
    const first = Date.parse("2026-09-01T06:00:00.000Z")
    save(
      at("2026-08-31T06:00:00.000Z"),
      ...Array.from({ length: 1500 }, (_row, index) =>
        at(new Date(first + index * 7_200_000).toISOString(), { calendarId }),
      ),
    )
    const prepare = jest.spyOn(database.sqlite, "prepare")
    expect(readLastClassDay(PARIS)).toBe(day)
    const statements = prepare.mock.calls.map(([sql]) => sql)
    prepare.mockRestore()
    const reads = statements.filter((sql) => sql.includes("calendar_events"))
    // A second read would have an offset, and be another statement.
    expect(new Set(reads).size).toBe(1)
    const plan = database.sqlite
      .prepare(`EXPLAIN QUERY PLAN ${reads[0]}`)
      .all(0, "cal-1", 50) as { detail: string }[]
    const steps = plan.map(({ detail }) => detail).join("\n")
    expect(steps).toContain("USING INDEX calendar_events_range_idx")
    expect(steps).toMatch(/SEARCH candidate USING INDEX .* \(uid=\?\)/u)
    expect(steps).not.toMatch(/SCAN |TEMP B-TREE/u)
  })
})
