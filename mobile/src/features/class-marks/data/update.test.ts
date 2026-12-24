/** @jest-environment ./jest/node-environment.js */

import type { ExamOverridesSet } from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { calendarEvents, db, sql } from "@/db"
import migrations from "@/db/migrations/migrations"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { getString, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
  migrationsUpTo,
} from "@/test-support/app-database"
import {
  marksOfToday,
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

import { setClassExam, showAgain } from "./actions"
import { getMarkBook } from "./store"
import type { HiddenEventsSet } from "./types"

// A phone with a thousand marks takes the update, goes back to the version before, and
// takes the update again. The version before is played by what it writes: the two texts,
// and a refresh that replaces the classes at once.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

type Marks = HiddenEventsSet & ExamOverridesSet

const range = (prefix: string, from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => `${prefix}${from + index}`)

/** The marks of `count` classes named with this prefix, and those of the subjects. */
const marksOf = (prefix: string): Marks => ({
  uidHiddenEvents: range(prefix, 0, 300),
  namedHiddenEvents: range("Subject ", 300, 400),
  forcedUids: [...range(prefix, 200, 400), ...range("pers-", 0, 25)],
  dismissedUids: range(prefix, 0, 100),
  forcedSubjects: range("subject ", 100, 150),
  dismissedSubjects: range("subject ", 150, 200),
})

const GONE = range("GONE-", 0, 100)

const OLD: Marks = {
  ...marksOf("C-"),
  uidHiddenEvents: [...range("C-", 0, 300), ...GONE],
  forcedUids: [...marksOf("C-").forcedUids, ...GONE.slice(0, 75)],
}

const sorted = (marks: Marks) =>
  Object.fromEntries(
    Object.entries(marks).map(([name, list]) => [
      name,
      (list as string[]).toSorted(),
    ]),
  )

const classRows = (prefix: string, hours = 0) =>
  Array.from({ length: 400 }, (_, index) =>
    classRow({
      uid: `${prefix}${index}`,
      title: `Subject ${index}`,
      start: new Date(Date.UTC(2026, 9, 5 + index, 6 + hours)).toISOString(),
    }),
  )

function refreshAsBefore(rows: ReturnType<typeof classRow>[]): void {
  db.transaction((tx) => {
    tx.delete(calendarEvents)
      .where(sql`1 = 1`)
      .run()
    for (let index = 0; index < rows.length; index += 50)
      tx.insert(calendarEvents)
        .values(rows.slice(index, index + 50))
        .run()
  })
}

const texts = () => [
  getString(STORAGE_KEYS.hiddenEvents),
  getString(STORAGE_KEYS.examOverrides),
]

let database: NodeExpoDatabase

const hasMarkTable = () =>
  database.sqlite
    .prepare("SELECT 1 FROM sqlite_master WHERE name = 'class_marks'")
    .get() !== undefined

it("is a phone with a thousand marks", () => {
  expect(Object.values(OLD).flat()).toHaveLength(1000)
  expect(OLD.forcedSubjects.map(normalizeSubjectKey)).toEqual(
    OLD.forcedSubjects,
  )
})

// In this order: the file has one database, and it cannot lose a migration.
describe.each([
  ["an older build, before the rows", 8, false],
  ["the build before", migrations.journal.entries.length, true],
])("a phone on %s", (_name, count, knowsRows) => {
  beforeEach(async () => {
    database = await migrateAppDatabase(db, migrationsUpTo(count))
    if (hasMarkTable() !== knowsRows) throw new Error("Not that build")
    clearAppDatabase(database)
    removeOldTexts()
    insertCalendars("cal-1")
    for (const uid of range("pers-", 0, 25)) insertPersonalEvent(uid)
    refreshAsBefore(classRows("C-"))
    saveOldTexts(OLD)
  })

  it("keeps every mark through the update, twice, and the way back", async () => {
    const before = texts()

    await migrateAppDatabase()
    expect(marksOfToday()).toEqual(sorted(marksOf("C-")))
    const imported = readMarkTable()
    expect(marksOfToday()).toEqual(sorted(marksOf("C-")))
    expect(readMarkTable()).toEqual(imported)
    // The classes that were gone hide nothing: only their number is known.
    expect(getMarkBook().lostHides).toHaveLength(100)

    // The school makes every class again, with another id and another time, then puts
    // them back at their time: first nothing is marked, then the same classes are.
    await commitSync(classRows("NEW-", 1))
    expect(marksOfToday()).toMatchObject({
      uidHiddenEvents: [],
      forcedUids: range("pers-", 0, 25).toSorted(),
      dismissedUids: [],
    })
    expect(getMarkBook().lostHides).toHaveLength(400)
    await commitSync(classRows("NEW-"))
    expect(marksOfToday()).toEqual(sorted(marksOf("NEW-")))

    // Two edits on this version: the way back does not know them, and keeps its texts.
    setClassExam("NEW-150", "dismissed")
    showAgain({ classes: ["NEW-0"] })
    expect(texts()).toEqual(before)

    // Back on the build before, that refreshes, hides a class and shows another.
    refreshAsBefore(classRows("NEW-"))
    saveOldTexts({
      ...OLD,
      uidHiddenEvents: [
        ...OLD.uidHiddenEvents.filter((uid) => uid !== "GONE-0"),
        "NEW-350",
      ],
    })

    // And the update again: what each version changed is there, and nothing else.
    await migrateAppDatabase()
    marksOfToday()
    await commitSync(classRows("LAST-"))
    const last = marksOf("LAST-")
    expect(marksOfToday()).toEqual(
      sorted({
        ...last,
        uidHiddenEvents: [...last.uidHiddenEvents.slice(1), "LAST-350"],
        dismissedUids: [...last.dismissedUids, "LAST-150"],
      }),
    )
    expect(getMarkBook().lostHides).toHaveLength(99)
  })
})
