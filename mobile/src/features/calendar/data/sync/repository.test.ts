/** @jest-environment ./jest/node-environment.js */

import { calendarEvents, db } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { classRow, insertCalendars } from "@/test-support/task-database"

import { commitSync, replaceAll } from "./repository"

// On a real SQLite: a refresh replaces the whole timetable or nothing of it. What it
// does for the tasks is proved in event-checklists/data/class-copies.test.ts.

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

const stored = () =>
  db
    .select()
    .from(calendarEvents)
    .all()
    .map(({ uid, title }) => [uid, title])

const row = (uid: string, title = uid, calendarId = "cal-1") =>
  classRow({ uid, title, calendarId })

const many = (count: number) =>
  Array.from({ length: count }, (_, index) => row(`ev-${index}`))

describe("replaceAll", () => {
  it("replaces every row, and stores each one as it came", async () => {
    await replaceAll([row("old")])
    await replaceAll([row("ev-1"), row("ev-2")])
    expect(db.select().from(calendarEvents).all()).toEqual([
      { ...row("ev-1"), displayUid: null, sourceOrder: 0, isPreferred: true },
      { ...row("ev-2"), displayUid: null, sourceOrder: 1, isPreferred: true },
    ])
  })

  it("empties the table without a row, and says so", async () => {
    await replaceAll([row("old")])
    const statements: string[] = []
    database.onExecute = (source) => void statements.push(source)
    await replaceAll([])
    database.onExecute = undefined
    expect(stored()).toEqual([])
    // A DELETE without WHERE does not reach SQLite's update hook.
    expect(statements).toContainEqual(
      expect.stringMatching(/^delete from "calendar_events" where/u),
    )
  })

  it("keeps the timetable of before when a write fails halfway", async () => {
    await replaceAll([row("old")])
    let inserts = 0
    database.onExecute = (source) => {
      if (source.startsWith('insert into "calendar_events"') && ++inserts === 3)
        throw new Error("disk full")
    }
    await expect(replaceAll(many(120))).rejects.toThrow("disk full")
    database.onExecute = undefined
    expect(inserts).toBe(3)
    expect(stored()).toEqual([["old", "old"]])
  })

  it("keeps the first row of each trimmed uid per calendar and drops a blank one", async () => {
    // Two groups that share a lecture or a public holiday have the same uid.
    await replaceAll([
      row("holiday", "first"),
      row(" holiday ", "padded"),
      row("holiday", "second", "cal-2"),
      row(" ev-2 ", "trimmed"),
      row("   ", "blank"),
    ])
    expect(stored()).toEqual([
      ["holiday", "first"],
      ["holiday", "second"],
      ["ev-2", "trimmed"],
    ])
  })

  it("finds a second row with the same uid far from the first", async () => {
    await replaceAll([...many(60), row("ev-0", "again")])
    expect(stored()).toHaveLength(60)
  })

  it("performs zero SQL writes when re-syncing identical rows", async () => {
    const initial = many(20)
    await replaceAll(initial)
    const writes: string[] = []
    database.onExecute = (source) => {
      if (/^(?:insert|update|delete)\b/iu.test(source)) writes.push(source)
    }
    await replaceAll(initial)
    database.onExecute = undefined
    expect(writes).toEqual([])
    expect(stored()).toHaveLength(20)
  })

  it("applies incremental insert, update, order-only update, and delete accurately", async () => {
    await replaceAll([
      row("removed", "Removed"),
      row("unchanged", "Unchanged"),
      row("edited", "Before"),
    ])
    const writes: string[] = []
    database.onExecute = (source) => {
      if (/^(?:insert|update|delete)\b/iu.test(source)) writes.push(source)
    }
    await replaceAll([
      row("added", "Added"),
      row("unchanged", "Unchanged"),
      { ...row("edited", "After"), allDay: true, location: "Lab 3" },
    ])
    database.onExecute = undefined

    // 1 delete (removed), 1 full update (edited), 1 insert (added);
    // "unchanged" kept sourceOrder=1 so it is untouched.
    expect(writes).toHaveLength(3)
    expect(
      db
        .select()
        .from(calendarEvents)
        .all()
        .sort((a, b) => a.sourceOrder - b.sourceOrder),
    ).toEqual([
      {
        ...row("added", "Added"),
        displayUid: null,
        sourceOrder: 0,
        isPreferred: true,
      },
      {
        ...row("unchanged", "Unchanged"),
        displayUid: null,
        sourceOrder: 1,
        isPreferred: true,
      },
      {
        ...row("edited", "After"),
        allDay: true,
        location: "Lab 3",
        displayUid: null,
        sourceOrder: 2,
        isPreferred: true,
      },
    ])
  })

  it("rolls back atomically if an incremental update fails mid-transaction", async () => {
    await replaceAll([row("ev-1", "Old 1"), row("ev-2", "Old 2")])
    let updates = 0
    database.onExecute = (source) => {
      if (source.startsWith('update "calendar_events"') && ++updates === 2)
        throw new Error("io error")
    }
    await expect(
      replaceAll([row("ev-1", "New 1"), row("ev-2", "New 2")]),
    ).rejects.toThrow("io error")
    database.onExecute = undefined
    expect(stored()).toEqual([
      ["ev-1", "Old 1"],
      ["ev-2", "Old 2"],
    ])
  })
})

describe("commitSync", () => {
  it("writes only the rows of the calendars still there, counted by source", async () => {
    insertCalendars("cal-1", "cal-2")
    await expect(
      commitSync([
        row("kept"),
        row("kept", "copy", "cal-2"),
        row("orphan", "orphan", "cal-removed"),
      ]),
    ).resolves.toEqual({
      written: 2,
      received: new Set(["cal-1", "cal-2"]),
    })
    expect(stored()).toEqual([
      ["kept", "kept"],
      ["kept", "copy"],
    ])
  })

  it("empties the table when the last calendar went away during the request", async () => {
    await replaceAll([row("old")])
    await expect(commitSync([row("ev-1")])).resolves.toEqual({
      written: 0,
      received: new Set(),
    })
    expect(stored()).toEqual([])
  })
})
