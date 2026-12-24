/** @jest-environment ./jest/node-environment.js */

import { calendarEvents, db, userCalendars } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import {
  findAll,
  getById,
  getByToken,
  remove,
  setVisible,
  updateName,
  updateNames,
  upsert,
} from "./repository"
import { calendarToRow, type UserCalendar } from "./types"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

const calendar: UserCalendar = {
  id: "cal-1",
  token: "tok-1",
  name: "ENSEEIHT",
  schoolName: "ENSEEIHT",
  schoolId: "school-1",
  lastUpdatedAt: new Date("2026-06-14T09:00:00.000Z"),
  createdAt: new Date("2026-06-10T08:00:00.000Z"),
  visible: true,
}
const second: UserCalendar = {
  ...calendar,
  id: "cal-2",
  token: "tok-2",
  visible: false,
}

const seed = () =>
  db.insert(userCalendars).values([calendar, second].map(calendarToRow)).run()

const seedClass = (uid: string, userCalendarId: string) =>
  db
    .insert(calendarEvents)
    .values({
      uid,
      title: uid,
      color: "#1E88E5",
      groupColor: "#1E88E5",
      startsAt: "2026-06-16T09:00:00.000Z",
      endsAt: "2026-06-16T10:30:00.000Z",
      exportedAt: "2026-06-15T08:00:00.000Z",
      allDay: false,
      teachers: "[]",
      tags: "[]",
      type: "cm",
      userCalendarId,
    })
    .run()

const classes = () =>
  db
    .select()
    .from(calendarEvents)
    .all()
    .map(({ uid }) => uid)

describe("user-calendars repository", () => {
  it("findAll, getById and getByToken read calendars back as they were", async () => {
    seed()
    expect(await findAll()).toEqual([calendar, second])
    expect(await getById("cal-2")).toEqual(second)
    expect(await getByToken("tok-1")).toEqual(calendar)
    expect(await getById("missing")).toBeUndefined()
    expect(await getByToken("missing")).toBeUndefined()
  })

  it("upsert stores a new calendar, with its dates as ISO text", async () => {
    await upsert(calendar)
    expect(await findAll()).toEqual([calendar])
    expect(db.select().from(userCalendars).get()).toMatchObject({
      id: "cal-1",
      lastUpdatedAt: "2026-06-14T09:00:00.000Z",
    })
  })

  it("upsert replaces the calendar that has the same id", async () => {
    seed()
    await upsert({ ...calendar, name: "Renamed" })
    expect(await findAll()).toEqual([{ ...calendar, name: "Renamed" }, second])
  })

  it("remove deletes the calendar and its synced classes only", async () => {
    seed()
    seedClass("e-1", "cal-1")
    seedClass("e-2", "cal-2")
    await remove("cal-1")
    expect(await findAll()).toEqual([second])
    expect(classes()).toEqual(["e-2"])
  })

  it("remove keeps the classes when the calendar cannot be deleted", async () => {
    seed()
    seedClass("e-1", "cal-1")
    database.onExecute = (source) => {
      if (/^delete from "user_calendars"/iu.test(source))
        throw new Error("disk full")
    }
    await expect(remove("cal-1")).rejects.toThrow("disk full")
    expect(await findAll()).toHaveLength(2)
    expect(classes()).toEqual(["e-1"])
  })

  it("setVisible changes that calendar only", async () => {
    seed()
    await setVisible("cal-1", false)
    expect(await findAll()).toEqual([{ ...calendar, visible: false }, second])
  })

  // The sync writes names through this. A full-row write there would carry
  // fromCalendarForPublic's hard-coded `visible: true` and unhide a hidden
  // calendar on every sync.
  it("updateNames changes names only: a hidden calendar stays hidden", async () => {
    seed()
    await updateNames([
      { id: "cal-1", name: "L3 Informatique" },
      { id: "cal-2", name: "M1 Réseaux" },
      { id: "missing", name: "Nobody" },
    ])
    expect(await findAll()).toEqual([
      { ...calendar, name: "L3 Informatique" },
      { ...second, name: "M1 Réseaux" },
    ])
  })

  it("updateNames changes no name when one of them fails", async () => {
    seed()
    let updates = 0
    database.onExecute = (source) => {
      if (/^update/iu.test(source) && ++updates === 2)
        throw new Error("disk full")
    }
    await expect(
      updateNames([
        { id: "cal-1", name: "L3 Informatique" },
        { id: "cal-2", name: "M1 Réseaux" },
      ]),
    ).rejects.toThrow("disk full")
    expect(await findAll()).toEqual([calendar, second])
  })

  it("updateNames with nothing to rename does not touch the database", async () => {
    const statements: string[] = []
    database.onExecute = (source) => void statements.push(source)
    await updateNames([])
    expect(statements).toEqual([])
  })

  it("updateName changes the name only, and never adds a calendar", async () => {
    seed()
    await updateName("cal-2", "L3 Informatique")
    await expect(updateName("missing", "Anything")).resolves.toBeUndefined()
    expect(await findAll()).toEqual([
      calendar,
      { ...second, name: "L3 Informatique" },
    ])
  })
})
