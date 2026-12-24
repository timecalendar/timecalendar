/** @jest-environment ./jest/node-environment.js */

import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import {
  calendarEvents,
  classMarks,
  db,
  personalEvents,
  subjectOverrides,
} from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { getString, setString, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  examOfEvent,
  marksOfToday,
  readImportedTexts,
  readMarkTable,
  removeOldTexts,
  saveOldTexts,
} from "@/test-support/class-marks-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertPersonalEvent,
} from "@/test-support/task-database"

import { hideClass, setClassExam, setSubjectExam, showAgain } from "./actions"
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
  removeOldTexts()
  insertCalendars("cal-1")
  // As the version before leaves them: nothing was read yet.
  db.insert(calendarEvents).values(TIMETABLE).run()
})

const texts = () => [
  getString(STORAGE_KEYS.hiddenEvents),
  getString(STORAGE_KEYS.examOverrides),
]

describe("the first start", () => {
  it("turns every mark into a row, and leaves the texts as they are", () => {
    saveOldTexts({
      uidHiddenEvents: ["C-1"],
      namedHiddenEvents: ["Droit"],
      forcedUids: ["C-1"],
      dismissedUids: ["C-2"],
      forcedSubjects: ["algèbre td"],
      dismissedSubjects: ["jury"],
    })
    const before = texts()
    expect(marksOfToday()).toEqual({
      uidHiddenEvents: ["C-1"],
      namedHiddenEvents: ["Droit"],
      forcedUids: ["C-1"],
      dismissedUids: ["C-2"],
      forcedSubjects: ["algèbre td"],
      dismissedSubjects: ["jury"],
    })
    expect(texts()).toEqual(before)
    const rows = readMarkTable()
    expect(rows).toHaveLength(2)
    // One record for the class, under the key made from the class itself.
    expect(rows.find(({ classUid }) => classUid === "C-1")).toMatchObject({
      hidden: true,
      exam: "forced",
      class: expect.stringContaining("Algèbre TD") as string,
    })
  })

  it("uses the key of a subject as it is stored", () => {
    // The key of this key is the one of another subject.
    const key = normalizeSubjectKey("E\u200b\u0301conomie")
    saveOldTexts({ forcedSubjects: [key] })
    expect(marksOfToday().forcedSubjects).toEqual([key])
  })

  it("does nothing without a text, or with an empty one", () => {
    expect(marksOfToday()).toEqual(NOTHING)
    removeOldTexts()
    saveOldTexts({})
    expect(marksOfToday()).toEqual(NOTHING)
    expect(readMarkTable()).toEqual([])
    expect(db.select().from(subjectOverrides).all()).toEqual([])
  })

  it("prefers the exam when an id or a subject is in both lists, as before", () => {
    saveOldTexts({
      forcedUids: ["C-1"],
      dismissedUids: ["C-1"],
      forcedSubjects: ["jury"],
      dismissedSubjects: ["jury"],
    })
    expect(marksOfToday()).toEqual({
      ...NOTHING,
      forcedUids: ["C-1"],
      forcedSubjects: ["jury"],
    })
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
    saveOldTexts({ namedHiddenEvents: [" DROIT "] })
    expect(marksOfToday().namedHiddenEvents).toEqual(["Droit"])
    expect(db.select().from(subjectOverrides).all()).toMatchObject([
      { rawTitle: "Droit", customTitle: "Droit civil", note: "Salle 3" },
    ])
  })

  it("moves the mark of a personal event onto the event", () => {
    insertPersonalEvent(" \u00a0pers-1\u00a0")
    insertPersonalEvent("pers-2")
    saveOldTexts({
      // The old app never hid a personal event by its id: nothing to move.
      uidHiddenEvents: ["pers-1"],
      forcedUids: ["pers-1"],
      dismissedUids: ["pers-2"],
    })
    expect(marksOfToday()).toEqual({
      ...NOTHING,
      forcedUids: ["pers-1"],
      dismissedUids: ["pers-2"],
    })
    expect(examOfEvent("pers-1")).toBe("forced")
    expect(examOfEvent("pers-2")).toBe("dismissed")
    expect(readMarkTable()).toEqual([])
    expect(getMarkBook().lostHides).toEqual([])
  })
})

it("keeps both events when their ids only differ by blanks", () => {
  insertPersonalEvent("e")
  insertPersonalEvent("\u00a0e\u00a0")
  database.sqlite.exec(
    "UPDATE personal_events SET description = 'only here' WHERE uid != 'e'",
  )
  saveOldTexts({ forcedUids: ["e"] })
  expect(marksOfToday().forcedUids).toContain("e")
  expect(db.select().from(personalEvents).all()).toMatchObject([
    { uid: "e", exam: "forced", description: null },
    { uid: "\u00a0e\u00a0", exam: null, description: "only here" },
  ])
})

describe("a class unknown at the import", () => {
  it("keeps its id, hides nothing, and follows once it was seen", async () => {
    saveOldTexts({ uidHiddenEvents: ["LATER"], forcedUids: ["LATER"] })
    expect(marksOfToday()).toEqual(NOTHING)
    expect(readMarkTable()).toMatchObject([{ class: null, classUid: "LATER" }])
    expect(getMarkBook().lostHides).toMatchObject([{ savedClass: null }])

    const later = { title: "Physique", start: "2026-11-02T09:00:00.000Z" }
    await commitSync([...TIMETABLE, classRow({ uid: "LATER", ...later })])
    expect(getMarkBook().hidden.uidHiddenEvents).toEqual(["LATER"])
    expect(getMarkBook().exams.forcedUids).toEqual(["LATER"])
    expect(getMarkBook().lostHides).toEqual([])

    // From now on the copy finds it, not the id.
    await commitSync([...TIMETABLE, classRow({ uid: "NEW", ...later })])
    expect(marksOfToday()).toMatchObject({
      uidHiddenEvents: ["NEW"],
      forcedUids: ["NEW"],
    })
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
    setString(STORAGE_KEYS.examOverrides, text)
    expect(marksOfToday()).toEqual(NOTHING)
    expect(readImportedTexts()).toEqual([])
    expect(texts()).toEqual([text, text])

    saveOldTexts({ uidHiddenEvents: ["C-1"], forcedUids: ["C-2"] })
    expect(marksOfToday()).toEqual({
      ...NOTHING,
      uidHiddenEvents: ["C-1"],
      forcedUids: ["C-2"],
    })
  })

  it("of a mark does not stop the import", async () => {
    hideClass("C-1")
    db.update(classMarks)
      .set({
        class: '{"titleKey":{"toString":0},"start":"2026-10-05T06:00:00Z"}',
      })
      .run()
    saveOldTexts({ forcedUids: ["C-1"] })
    await commitSync(TIMETABLE)
    expect(marksOfToday().forcedUids).toEqual(["C-1"])
  })

  it("keeps the half that can be read", () => {
    setString(
      STORAGE_KEYS.hiddenEvents,
      '{"uidHiddenEvents":["C-1"],"namedHiddenEvents":7}',
    )
    expect(marksOfToday().uidHiddenEvents).toEqual(["C-1"])
  })

  it("takes no mark away when a text that was read gets damaged", () => {
    saveOldTexts({ uidHiddenEvents: ["C-1"], forcedUids: ["C-1"] })
    const before = marksOfToday()
    setString(STORAGE_KEYS.hiddenEvents, "{oops")
    setString(STORAGE_KEYS.examOverrides, '{"forcedUids":null}')
    expect(marksOfToday()).toEqual(before)
    removeOldTexts()
    expect(marksOfToday()).toEqual(before)
  })
})

describe("the next starts", () => {
  it("write nothing when the texts did not change", () => {
    saveOldTexts({ uidHiddenEvents: ["C-1", "GONE"], forcedUids: ["C-2"] })
    marksOfToday()
    const rows = [readMarkTable(), readImportedTexts()]
    let writes = 0
    database.onExecute = (source) => {
      if (/^(insert|update|delete)/iu.test(source)) writes += 1
    }
    marksOfToday()
    expect(writes).toBe(0)
    database.onExecute = undefined
    expect([readMarkTable(), readImportedTexts()]).toEqual(rows)
  })

  it("never bring back a mark the student removed", async () => {
    saveOldTexts({
      uidHiddenEvents: ["C-1"],
      namedHiddenEvents: ["Droit"],
      forcedUids: ["C-1"],
      forcedSubjects: ["droit"],
    })
    marksOfToday()
    showAgain({ classes: ["C-1"], subjects: ["droit" as never] })
    setClassExam("C-1", null)
    setSubjectExam("droit" as never, null)
    expect(marksOfToday()).toEqual(NOTHING)
    await commitSync([classRow({ uid: "C-1" }), classRow({ uid: "NEW" })])
    expect(marksOfToday()).toEqual(NOTHING)
  })

  it("take what the version before changed, and only that", () => {
    saveOldTexts({
      uidHiddenEvents: ["C-1", "C-2"],
      forcedUids: ["C-1", "C-2"],
      dismissedSubjects: ["jury"],
    })
    marksOfToday()
    // With this version: one mark goes, one comes.
    setClassExam("C-1", null)
    hideClass("C-3")
    expect(getMarkBook().hiddenSubjects).toEqual([])
    // Back on the version before: it still shows its own text, and changes it.
    saveOldTexts({
      uidHiddenEvents: ["C-1"],
      namedHiddenEvents: ["Jury"],
      forcedUids: ["C-1", "C-2"],
      dismissedUids: ["C-3"],
    })
    expect(marksOfToday()).toEqual({
      uidHiddenEvents: ["C-1", "C-3"],
      namedHiddenEvents: ["Jury"],
      forcedUids: ["C-2"],
      dismissedUids: ["C-3"],
      forcedSubjects: [],
      dismissedSubjects: [],
    })
  })

  it("show again a class whose id the school gave to another one", async () => {
    saveOldTexts({ uidHiddenEvents: ["C-1"], forcedUids: ["C-1"] })
    marksOfToday()
    await commitSync([
      classRow({ uid: "NEW" }),
      classRow({
        uid: "C-1",
        title: "Anglais",
        start: "2026-10-28T06:00:00.000Z",
      }),
    ])
    expect(marksOfToday()).toMatchObject({
      uidHiddenEvents: ["NEW"],
      forcedUids: ["NEW"],
    })
    // "Show all" in the version before, which only knows the id.
    saveOldTexts({})
    expect(marksOfToday()).toEqual(NOTHING)
  })

  it("take one mark away after the school swapped two ids", async () => {
    const [first, second] = [TIMETABLE[0]!, TIMETABLE[1]!]
    saveOldTexts({
      uidHiddenEvents: ["C-1", "C-2"],
      forcedUids: ["C-1", "C-2"],
    })
    marksOfToday()
    await commitSync([
      { ...first, uid: "C-2" },
      { ...second, uid: "C-1" },
    ])
    expect(marksOfToday().forcedUids).toEqual(["C-1", "C-2"])
    // The version before shows the class that has this id today.
    saveOldTexts({ uidHiddenEvents: ["C-2"], forcedUids: ["C-2"] })
    expect(marksOfToday()).toEqual({
      ...NOTHING,
      uidHiddenEvents: ["C-2"],
      forcedUids: ["C-2"],
    })
    saveOldTexts({})
    expect(marksOfToday()).toEqual(NOTHING)
  })

  it("keep what the student said of the class that has the id now", async () => {
    const [first, second] = [TIMETABLE[0]!, TIMETABLE[1]!]
    saveOldTexts({ forcedUids: ["C-1"] })
    marksOfToday()
    await commitSync([
      { ...first, uid: "C-2" },
      { ...second, uid: "C-1" },
    ])
    setClassExam("C-1", "dismissed")
    saveOldTexts({})
    expect(marksOfToday()).toEqual({ ...NOTHING, dismissedUids: ["C-1"] })
  })

  it("change a mark that went from one list to the other", () => {
    saveOldTexts({ forcedUids: ["C-1"], forcedSubjects: ["jury"] })
    marksOfToday()
    saveOldTexts({ dismissedUids: ["C-1"], dismissedSubjects: ["jury"] })
    expect(marksOfToday()).toEqual({
      ...NOTHING,
      dismissedUids: ["C-1"],
      dismissedSubjects: ["jury"],
    })
    saveOldTexts({ forcedUids: ["C-1"] })
    expect(marksOfToday()).toEqual({ ...NOTHING, forcedUids: ["C-1"] })
  })
})

it("the import is one step: a failure leaves the database as it was", () => {
  saveOldTexts({ uidHiddenEvents: ["C-1"], forcedUids: ["C-2"] })
  let left = 2
  database.onExecute = (source) => {
    if (/^insert into "imported_texts"/iu.test(source) && (left -= 1) === 0)
      throw new Error("disk full")
  }
  expect(marksOfToday()).toEqual(NOTHING)
  database.onExecute = undefined
  expect(db.select().from(classMarks).all()).toEqual([])
  expect(readImportedTexts()).toEqual([])
  expect(marksOfToday()).toMatchObject({
    uidHiddenEvents: ["C-1"],
    forcedUids: ["C-2"],
  })
})
