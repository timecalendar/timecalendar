/** @jest-environment ./jest/node-environment.js */
import { calendarEvents, db, eq, userCalendars } from "@/db"
import { setTimezonePreference } from "@/features/settings/prefs"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  saveEvents,
} from "@/test-support/task-database"
import { expectWatchDocument } from "@/test-support/watch-document"
import { BASKET, DENTIST, WEEKLY_SERIES } from "@/test-support/weekly-series"

import { buildWatchDocument, WATCH_DAYS } from "./build-document"
import { readWatchTimetable } from "./read-timetable"

// What the document holds, from a real database. The names, colors and marks are in the
// table of cases that it shares with the widgets (widgets/data/read-snapshot.sqlite.test).

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({ randomUUID: () => "id" }))

/** Monday 26 October 2026, 14:00 in Paris: the clocks changed the day before. */
const NOW = new Date("2026-10-26T13:00:00.000Z")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  setTimezonePreference("Europe/Paris")
  insertCalendars("cal-1", "cal-2")
})
afterEach(() => setTimezonePreference("system"))

type Row = Partial<typeof calendarEvents.$inferInsert> & { uid: string }

const save = (...rows: Row[]) => {
  for (const row of rows)
    db.insert(calendarEvents)
      .values({ ...classRow({ uid: row.uid }), ...row })
      .run()
}
/** A class, or another row, by its two dates. */
const row = (uid: string, startsAt: string, endsAt: string, rest = {}) => ({
  uid,
  startsAt: new Date(startsAt).toISOString(),
  endsAt: new Date(endsAt).toISOString(),
  ...rest,
})
const wholeDay = (uid: string, first: string, after: string) =>
  row(uid, `${first}T00:00:00Z`, `${after}T00:00:00Z`, { allDay: true })

const setCalendar = (id: string, values: object) =>
  db.update(userCalendars).set(values).where(eq(userCalendars.id, id)).run()

function read(now = NOW, days = WATCH_DAYS) {
  const document = buildWatchDocument(readWatchTimetable(now), {
    revision: 7,
    days,
  })
  expectWatchDocument(document)
  return document
}
const uidsOf = (events: { uid: string }[]) => events.map(({ uid }) => uid)

it("has the whole classes of 14 days, today included, sorted, without the ones that are over", () => {
  save(
    row("next-monday", "2026-11-02T08:00Z", "2026-11-02T09:00Z"),
    row("over", "2026-10-26T09:00Z", "2026-10-26T13:00Z"),
    row("now", "2026-10-26T12:00Z", "2026-10-26T14:00Z", {
      title: "Algebra",
      location: "B12",
      teachers: '["Mme Exemple","M. Test"]',
    }),
    row("last", "2026-11-08T22:59Z", "2026-11-09T01:00Z"),
    row("too-far", "2026-11-08T23:00Z", "2026-11-09T01:00Z"),
  )
  const document = read()
  expect(document).toMatchObject({
    version: 1,
    revision: 7,
    locale: "en",
    timeZone: "Europe/Paris",
    state: "ready",
    // Midnight in Paris, 14 days after the one of today.
    through: "2026-11-08T23:00:00.000Z",
    allDay: [],
  })
  expect(uidsOf(document.events)).toEqual(["now", "next-monday", "last"])
  expect(document.events[0]).toEqual({
    uid: "now",
    title: "Algebra",
    location: "B12",
    color: "#112233",
    isExam: false,
    teachers: ["Mme Exemple", "M. Test"],
    tasksLeft: 0,
    startsAt: "2026-10-26T12:00:00.000Z",
    endsAt: "2026-10-26T14:00:00.000Z",
  })
})

it("ends at a midnight of the zone, over a change of hour too", () => {
  expect(read(new Date("2026-10-20T10:00Z"))).toMatchObject({
    through: "2026-11-02T23:00:00.000Z",
  })
  expect(read(NOW, 1).through).toBe("2026-10-26T23:00:00.000Z")
})

it("gives whole days, and events of 24 hours or more, without an hour", () => {
  save(
    wholeDay("yesterday", "2026-10-25", "2026-10-26"),
    wholeDay("today", "2026-10-26", "2026-10-27"),
    wholeDay("holidays", "2026-10-20", "2026-11-20"),
    wholeDay("after", "2026-11-09", "2026-11-10"),
    // From 9:00 on Tuesday, in Paris.
    row("one-day", "2026-10-27T08:00Z", "2026-10-28T08:00Z"),
    row("to-midnight", "2026-10-28T23:00Z", "2026-10-30T23:00Z"),
    row("23-hours", "2026-10-31T08:00Z", "2026-11-01T07:00Z"),
  )
  const { events, allDay } = read()
  expect(uidsOf(events)).toEqual(["23-hours"])
  expect(
    allDay.map(({ uid, firstDay, dayAfterLast }) => [
      uid,
      firstDay,
      dayAfterLast,
    ]),
  ).toEqual([
    ["holidays", "2026-10-20", "2026-11-20"],
    ["today", "2026-10-26", "2026-10-27"],
    ["one-day", "2026-10-27", "2026-10-29"],
    ["to-midnight", "2026-10-29", "2026-10-31"],
  ])
})

it("has each date of an event that repeats, with its own id", () => {
  saveEvents(WEEKLY_SERIES)
  const { events } = read(new Date("2026-10-19T05:00Z"))
  expect(events.map(({ title, startsAt }) => [title, startsAt])).toEqual([
    // Moved to Friday.
    ["Basketball", "2026-10-23T16:30:00.000Z"],
    ["Dentist", "2026-10-27T09:00:00.000Z"],
    // 18:30 in Paris, after the change of hour.
    ["Basketball", "2026-10-29T17:30:00.000Z"],
  ])
  saveEvents({ rows: [BASKET], marks: [] })
  const dates = read(new Date("2026-11-16T05:00Z")).events
  expect(dates).toHaveLength(2)
  expect(new Set(uidsOf(dates)).size).toBe(2)
})

describe("events that end before they start", () => {
  // The app saves none from a school today. A database can hold some from before.
  const WRONG = [
    // Both days are today: over tomorrow.
    row("today", "2026-10-26T10:00Z", "2026-10-26T08:00Z"),
    row("began-yesterday", "2026-10-25T10:00Z", "2026-10-25T08:00Z"),
    // It begins a year late and ends today, or ended a year ago.
    row("starts-late", "2027-10-26T08:00Z", "2026-10-26T10:00Z"),
    row("ended-early", "2026-10-28T08:00Z", "2025-10-28T10:00Z"),
    row("both-too-far", "2027-10-26T08:00Z", "2027-10-25T10:00Z"),
    wholeDay("day-today", "2026-10-26", "2026-10-26"),
    wholeDay("day-late", "2027-10-27", "2026-10-27"),
    wholeDay("day-over", "2026-10-25", "2026-10-24"),
  ]
  const DENTIST_LATE = {
    ...DENTIST,
    startsAt: "2027-10-27T09:00:00.000Z",
  }

  it("are sent as they are until both of their days are over", () => {
    save(...WRONG)
    saveEvents({ rows: [DENTIST_LATE], marks: [] })
    const { events, allDay } = read()
    expect(uidsOf(events)).toEqual([
      "today",
      "ended-early",
      "starts-late",
      "dentist",
    ])
    expect(events[2]).toMatchObject({
      startsAt: "2027-10-26T08:00:00.000Z",
      endsAt: "2026-10-26T10:00:00.000Z",
    })
    expect(allDay).toMatchObject([
      { uid: "day-today", firstDay: "2026-10-26", dayAfterLast: "2026-10-26" },
      { uid: "day-late", firstDay: "2027-10-27", dayAfterLast: "2026-10-27" },
    ])
  })

  it("follow the choices of the student", () => {
    save({ ...WRONG[0]!, userCalendarId: "cal-2" })
    setCalendar("cal-2", { visible: false })
    expect(read().events).toEqual([])
  })
})

describe("the age", () => {
  const OLD = "2026-10-20T06:00:00.000Z"
  const RECENT = "2026-10-26T06:00:00.000Z"
  const inCalendar = (userCalendarId: string, day = "2026-10-27") =>
    row(`of ${userCalendarId}`, `${day}T08:00Z`, `${day}T09:00Z`, {
      userCalendarId,
    })
  const ageOf = () => read().refreshedAt

  beforeEach(() => {
    setCalendar("cal-1", { lastUpdatedAt: OLD })
    setCalendar("cal-2", { lastUpdatedAt: RECENT })
  })

  it("is the oldest of the calendars that have a class: a school that is down makes it old", () => {
    save(inCalendar("cal-1"), inCalendar("cal-2"))
    expect(ageOf()).toBe(OLD)
  })

  it("does not come from a calendar without a class in these days", () => {
    save(inCalendar("cal-1", "2026-12-01"), inCalendar("cal-2"))
    expect(ageOf()).toBe(RECENT)
  })

  it("does not come from a calendar that is not shown", () => {
    save(inCalendar("cal-1"), inCalendar("cal-2"))
    setCalendar("cal-1", { visible: false })
    expect(ageOf()).toBe(RECENT)
  })

  it("comes from a calendar with whole days only", () => {
    save(
      { ...wholeDay("day", "2026-10-27", "2026-10-28") },
      inCalendar("cal-2"),
    )
    expect(ageOf()).toBe(OLD)
  })

  it("is the newest one when no calendar has a class", () => {
    saveEvents({ rows: [DENTIST], marks: [] })
    expect(ageOf()).toBe(RECENT)
  })

  it("is null with events of the student only, and they never get old", () => {
    db.delete(userCalendars).run()
    saveEvents({ rows: [DENTIST], marks: [] })
    expect(read()).toMatchObject({ state: "ready", refreshedAt: null })
  })
})

it("is empty without a calendar, and ready with one that has no class", () => {
  expect(read()).toMatchObject({ state: "ready", events: [], allDay: [] })
  db.delete(userCalendars).run()
  expect(read()).toMatchObject({
    state: "empty",
    through: NOW.toISOString(),
    refreshedAt: null,
    events: [],
    allDay: [],
  })
})

/** Classes of an hour from Monday to Friday, `perDay` each day. */
function saveWeeks(weeks: number, perDay: number) {
  const monday = Date.parse("2026-10-26T06:00:00Z")
  for (let index = 0; index < weeks * 5 * perDay; index += 1) {
    const day = Math.floor(index / perDay)
    const date = Math.floor(day / 5) * 7 + (day % 5)
    const start = monday + date * 86_400_000 + (index % perDay) * 60_000
    save(
      row(
        `class-${index}`,
        new Date(start).toISOString(),
        new Date(start + 3_600_000).toISOString(),
      ),
    )
  }
}

it("has two weeks of a usual timetable of 25 classes a week, in less than 30 KB", () => {
  saveWeeks(3, 5)
  const document = read(new Date("2026-10-26T05:00Z"))
  expect(document.events).toHaveLength(50)
  expect(JSON.stringify(document).length).toBeLessThan(30 * 1024)
})

it("has 1,500 classes", () => {
  db.transaction(() => saveWeeks(2, 150))
  expect(read(new Date("2026-10-26T05:00Z")).events).toHaveLength(1500)
})
