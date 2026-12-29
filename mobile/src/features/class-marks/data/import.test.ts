/** @jest-environment ./jest/node-environment.js */

import {
  calendarEvents,
  classMarks,
  db,
  importedTexts,
  subjectOverrides,
} from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { getString, setString, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  marksOfToday,
  readMarkTable,
  removeOldText,
  saveOldText,
} from "@/test-support/class-marks-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertPersonalEvent,
} from "@/test-support/task-database"

import { hideClass, showAgain } from "./actions"
import { getMarkBook } from "./store"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const NOTHING = {
  uidHiddenEvents: [],
  namedHiddenEvents: [],
  forcedUids: [],
  dismissedUids: [],
  forcedSubjects: [],
  dismissedSubjects: [],
}

const TIMETABLE = [
  classRow({ uid: "C-1" }),
  classRow({ uid: "C-2", title: "Droit", start: "2026-10-06T06:00:00.000Z" }),
  classRow({ uid: "C-3", title: "Jury", start: "2026-10-07T06:00:00.000Z" }),
]

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  removeOldText()
  insertCalendars("cal-1")
  db.insert(calendarEvents).values(TIMETABLE).run()
})

const readText = () => getString(STORAGE_KEYS.hiddenEvents)
const readImports = () => db.select().from(importedTexts).all()

describe("the first start", () => {
  it("turns every hidden class into a row, and leaves the text as it is", () => {
    saveOldText({ uidHiddenEvents: ["C-1"], namedHiddenEvents: ["Droit"] })
    const before = readText()
    expect(marksOfToday()).toEqual({
      ...NOTHING,
      uidHiddenEvents: ["C-1"],
      namedHiddenEvents: ["Droit"],
    })
    expect(readText()).toBe(before)
    // Under the key made from the class itself.
    expect(readMarkTable()).toMatchObject([
      {
        classUid: "C-1",
        hidden: true,
        exam: null,
        class: expect.stringContaining("Algèbre TD") as string,
      },
    ])
    expect(readImports()).toMatchObject([
      { storageKey: STORAGE_KEYS.hiddenEvents },
    ])
  })

  it("does nothing without a text, or with an empty one", () => {
    expect(marksOfToday()).toEqual(NOTHING)
    expect(readImports()).toEqual([])
    saveOldText({})
    expect(marksOfToday()).toEqual(NOTHING)
    expect(readMarkTable()).toEqual([])
    expect(db.select().from(subjectOverrides).all()).toEqual([])
  })

  it("reads a text that the import of the old app saves after it", () => {
    expect(marksOfToday()).toEqual(NOTHING)
    saveOldText({ uidHiddenEvents: ["C-1"] })
    expect(marksOfToday().uidHiddenEvents).toEqual(["C-1"])
  })

  it("keeps the name, colour and note of a subject", () => {
    db.insert(subjectOverrides)
      .values({
        normalizedKey: "droit",
        rawTitle: "Droit",
        customTitle: "Droit civil",
        note: "Salle 3",
        updatedAt: "2026-09-01T00:00:00.000Z",
      })
      .run()
    saveOldText({ namedHiddenEvents: [" DROIT "] })
    expect(marksOfToday().namedHiddenEvents).toEqual(["Droit"])
    expect(db.select().from(subjectOverrides).all()).toMatchObject([
      { rawTitle: "Droit", customTitle: "Droit civil", note: "Salle 3" },
    ])
  })

  it("moves nothing onto a personal event: the old app hid none by its id", () => {
    insertPersonalEvent(" \u00a0pers-1\u00a0")
    saveOldText({ uidHiddenEvents: ["pers-1"] })
    expect(marksOfToday()).toEqual(NOTHING)
    expect(readMarkTable()).toEqual([])
    expect(getMarkBook().lostHides).toEqual([])
  })
})

describe("a class unknown at the import", () => {
  it("keeps its id, hides nothing, and follows once it was seen", async () => {
    saveOldText({ uidHiddenEvents: ["LATER"] })
    expect(marksOfToday()).toEqual(NOTHING)
    expect(readMarkTable()).toMatchObject([{ class: null, classUid: "LATER" }])
    expect(getMarkBook().lostHides).toMatchObject([{ savedClass: null }])

    const later = { title: "Physique", start: "2026-11-02T09:00:00.000Z" }
    await commitSync([...TIMETABLE, classRow({ uid: "LATER", ...later })])
    expect(getMarkBook().hidden.uidHiddenEvents).toEqual(["LATER"])
    expect(getMarkBook().lostHides).toEqual([])

    // From now on the copy finds it, not the id.
    await commitSync([...TIMETABLE, classRow({ uid: "NEW", ...later })])
    expect(marksOfToday().uidHiddenEvents).toEqual(["NEW"])
    expect(readMarkTable()).toHaveLength(1)
  })
})

describe("a damaged text", () => {
  it.each([
    ["not JSON", "{oops"],
    ["empty", ""],
    ["null", "null"],
    ["a list", "[]"],
    ["other types", '{"uidHiddenEvents":[1],"namedHiddenEvents":"x"}'],
  ])("%s: nothing is marked, and a repaired one is read later", (_, text) => {
    setString(STORAGE_KEYS.hiddenEvents, text)
    expect(marksOfToday()).toEqual(NOTHING)
    expect(readImports()).toEqual([])
    expect(readText()).toBe(text)

    saveOldText({ uidHiddenEvents: ["C-1"] })
    expect(marksOfToday()).toEqual({ ...NOTHING, uidHiddenEvents: ["C-1"] })
  })

  it("of a mark does not stop the import", async () => {
    hideClass("C-2")
    db.update(classMarks)
      .set({
        class: '{"titleKey":{"toString":0},"start":"2026-10-05T06:00:00Z"}',
      })
      .run()
    saveOldText({ uidHiddenEvents: ["C-1"] })
    await commitSync(TIMETABLE)
    expect(marksOfToday().uidHiddenEvents).toContain("C-1")
  })

  it("keeps the half that can be read", () => {
    setString(
      STORAGE_KEYS.hiddenEvents,
      '{"uidHiddenEvents":["C-1"],"namedHiddenEvents":7}',
    )
    expect(marksOfToday().uidHiddenEvents).toEqual(["C-1"])
  })
})

describe("the next starts", () => {
  it("write nothing", () => {
    saveOldText({ uidHiddenEvents: ["C-1", "GONE"] })
    marksOfToday()
    const rows = [readMarkTable(), readImports()]
    let writes = 0
    database.onExecute = (source) => {
      if (/^(insert|update|delete)/iu.test(source)) writes += 1
    }
    marksOfToday()
    expect(writes).toBe(0)
    database.onExecute = undefined
    expect([readMarkTable(), readImports()]).toEqual(rows)
  })

  it("never bring back a mark the student removed", async () => {
    saveOldText({ uidHiddenEvents: ["C-1"], namedHiddenEvents: ["Droit"] })
    marksOfToday()
    showAgain({ classes: ["C-1"], subjects: ["droit" as never] })
    expect(marksOfToday()).toEqual(NOTHING)
    await commitSync([classRow({ uid: "C-1" }), classRow({ uid: "NEW" })])
    expect(marksOfToday()).toEqual(NOTHING)
  })

  it("take no mark away when the text gets damaged or goes", () => {
    saveOldText({ uidHiddenEvents: ["C-1"] })
    const before = marksOfToday()
    setString(STORAGE_KEYS.hiddenEvents, "{oops")
    expect(marksOfToday()).toEqual(before)
    removeOldText()
    expect(marksOfToday()).toEqual(before)
  })
})

it("the import is one step: a failure leaves the database as it was", () => {
  saveOldText({ uidHiddenEvents: ["C-1"] })
  database.onExecute = (source) => {
    if (/^insert into "imported_texts"/iu.test(source))
      throw new Error("disk full")
  }
  expect(marksOfToday()).toEqual(NOTHING)
  database.onExecute = undefined
  expect(readMarkTable()).toEqual([])
  expect(readImports()).toEqual([])
  expect(marksOfToday().uidHiddenEvents).toEqual(["C-1"])
})
