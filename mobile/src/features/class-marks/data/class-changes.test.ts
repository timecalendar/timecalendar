/** @jest-environment ./jest/node-environment.js */

import type {
  ClassMarkRecord,
  TimetableClass,
} from "@timecalendar/client-core/classes"
import examples from "@timecalendar/client-core/examples/classes.json"

import {
  calendarEvents,
  classEventId,
  classMarks,
  db,
  userCalendars,
} from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  marksOfToday,
  removeOldTexts,
  saveOldTexts,
} from "@/test-support/class-marks-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  previousCache,
  shownId,
} from "@/test-support/task-database"

import { hideClass, setClassExam } from "./actions"
import { getMarkBook } from "./store"

// The table of examples of client-core, through the app's own refresh and marks on a
// real database: a class changes at the school, and its marks follow or not.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

type Example = (typeof examples.changes)[number] & { calendars?: string[] }

const classes: Readonly<Record<string, TimetableClass>> = examples.classes
const open = (names: readonly string[]) => names.map((name) => classes[name]!)

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  removeOldTexts()
})

const calendarsOf = (events: readonly TimetableClass[]) =>
  new Set(events.map(({ calendarId }) => calendarId || "cal-1"))

const refresh = (events: readonly TimetableClass[]) =>
  commitSync(events.map(classRow))

// Within one calendar only the first class with an id is stored. Blank ids are skipped.
const STORED_OTHERWISE: Readonly<Record<string, Example["expected"]>> = {
  "a class with an impossible offset": null,
  "a class with an invalid start": null,
  "a class without id at its title and time": { rule: 3, found: [1] },
}

const refreshes = {
  "marks saved by the version before": (uid: string) => {
    saveOldTexts({ uidHiddenEvents: [uid], forcedUids: [uid] })
    marksOfToday()
  },
  "marks saved by the version before, then a refresh at once": (uid: string) =>
    saveOldTexts({ uidHiddenEvents: [uid], forcedUids: [uid] }),
  "new marks": (uid: string) => {
    hideClass(uid)
    setClassExam(uid, "forced")
  },
}

describe.each(Object.entries(refreshes))("%s", (name, mark) => {
  it.each(examples.changes as Example[])(
    "follow a class: $name",
    async (example) => {
      const old = open(example.before)
      const now = open(example.after)
      insertCalendars(...calendarsOf(old))
      const isOld = name !== "new marks"
      await refresh(isOld ? previousCache(old) : old)
      // As the table gives it back: a broken character is repaired there.
      mark(
        isOld ? db.select().from(calendarEvents).get()!.uid : shownId(old[0]!),
      )
      db.delete(userCalendars).run()
      insertCalendars(...(example.calendars ?? calendarsOf(now)))
      await refresh(now)

      const expected =
        example.name in STORED_OTHERWISE
          ? STORED_OTHERWISE[example.name]
          : example.expected
      const stored = new Set(
        db
          .select({ uid: classEventId })
          .from(calendarEvents)
          .all()
          .map(({ uid }) => uid),
      )
      const uids = [
        ...new Set(expected?.found.map((rank) => shownId(now[rank]!))),
      ]
      const { hidden, exams, lostHides, hiddenClasses } = getMarkBook()
      const present = (list: readonly string[]) =>
        list.filter((uid) => stored.has(uid))
      expect(present(hidden.uidHiddenEvents)).toEqual(uids)
      expect(present(exams.forcedUids)).toEqual(uids)
      expect(hiddenClasses).toHaveLength(expected ? 1 : 0)
      expect(lostHides).toHaveLength(expected ? 0 : 1)
      // The class that is not found keeps its old name.
      if (!expected) expect(lostHides[0]?.savedClass?.start).toBeTruthy()
    },
  )
})

describe("the marks of the examples, as rows", () => {
  // The table keeps one class for each id.
  const storable = examples.marks.filter(({ timetable }) => {
    const uids = open(timetable).map(({ uid }) => uid)
    return new Set(uids).size === uids.length
  })

  it.each(storable)("$name", async (example) => {
    const now = open(example.timetable)
    insertCalendars(
      ...((example as { calendars?: string[] }).calendars ?? calendarsOf(now)),
    )
    await refresh(now)
    for (const {
      key,
      class: saved,
      hidden,
      exam,
    } of example.records as ClassMarkRecord[]) {
      const cleared = Object.entries({ hidden, exam }).filter(
        ([, value]) => value === null,
      )
      db.insert(classMarks)
        .values({
          key,
          class: saved ? JSON.stringify(saved) : null,
          hidden,
          exam,
          fieldStates:
            cleared.length > 0
              ? JSON.stringify(
                  Object.fromEntries(
                    cleared.map(([name]) => [name, "cleared"]),
                  ),
                )
              : null,
        })
        .run()
    }
    const uidsWhere = (
      test: (mark: {
        hidden?: boolean | null
        exam?: string | null
      }) => boolean,
    ) =>
      example.expected.marked
        .filter((mark) => test(mark as object))
        .flatMap(({ found }) => found.map((rank) => now[rank!]!.uid))
    const marks = marksOfToday()
    expect(marks.uidHiddenEvents).toEqual(uidsWhere(({ hidden }) => !!hidden))
    expect(marks.forcedUids).toEqual(uidsWhere(({ exam }) => exam === "forced"))
    expect(marks.dismissedUids).toEqual(
      uidsWhere(({ exam }) => exam === "dismissed"),
    )
  })
})
