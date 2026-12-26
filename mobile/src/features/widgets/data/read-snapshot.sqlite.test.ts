/** @jest-environment ./jest/node-environment.js */
import { act, renderHook } from "@testing-library/react-native"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { calendarEvents, db, eq, userCalendars } from "@/db"
import {
  hideClass,
  hideSubject,
  setClassExam,
  setSubjectExam,
} from "@/features/class-marks/data"
import { setTimezonePreference } from "@/features/settings/prefs"
import { saveSubjectOverride } from "@/features/subject-customization/data"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  clientOf,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  saveEvents,
} from "@/test-support/task-database"
import { DENTIST, WEEKLY_SERIES } from "@/test-support/weekly-series"

import { WIDGET_PUBLISH_DEBOUNCE_MS } from "./publisher"
import { readWidgetSnapshot } from "./read-snapshot"
import type { WidgetSnapshotV1 } from "./snapshot"
import { useWidgetSnapshotSync } from "./use-widget-snapshot-sync"

// The widgets of an open app and the read without React, on the same real database.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

/** A Monday morning, two weeks after the first practice of the weekly series. */
const NOW = new Date("2026-10-26T05:00:00.000Z")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: NOW })
  clearAppDatabase(database)
  insertCalendars("cal-1", "cal-2")
})
afterEach(async () => {
  jest.useRealTimers()
  setTimezonePreference("system")
  await i18n.changeLanguage("en")
})

type ClassRow = Parameters<typeof classRow>[0] &
  Partial<typeof calendarEvents.$inferInsert>

/** One class of an hour, on the day of `NOW` when it says nothing else. */
const saveClass = (hour: number, { ...row }: ClassRow) =>
  db
    .insert(calendarEvents)
    .values({
      ...classRow({
        start: `2026-10-26T${hour}:00:00.000Z`,
        end: `2026-10-26T${hour + 1}:00:00.000Z`,
        location: "B12",
        ...row,
      }),
      ...("allDay" in row && { allDay: row.allDay }),
      ...("fields" in row && { fields: row.fields }),
    })
    .run()

const saveTwoClasses = () => {
  saveClass(10, { uid: "algebra", title: "Algebra" })
  saveClass(12, { uid: "physics", title: "Physics" })
}

const rename = (title: string, edit: object) =>
  saveSubjectOverride({
    key: normalizeSubjectKey(title),
    rawTitle: title,
    ...edit,
  } as Parameters<typeof saveSubjectOverride>[0])

/** The database tells its changes on the next turn. */
const turn = () => jest.advanceTimersByTimeAsync(0)

/** What an open app gives to its widgets. */
async function readFromHooks(): Promise<WidgetSnapshotV1> {
  const setSnapshot = jest.fn((_json: string) => Promise.resolve())
  const { unmount } = await renderHook(() =>
    useWidgetSnapshotSync({ sink: { setSnapshot } }),
  )
  await act(() => jest.advanceTimersByTimeAsync(WIDGET_PUBLISH_DEBOUNCE_MS * 2))
  await unmount()
  expect(setSnapshot).toHaveBeenCalledTimes(1)
  return JSON.parse(setSnapshot.mock.calls[0]![0]) as WidgetSnapshotV1
}

// First: no screen has read the marks in this file yet.
it("knows the hidden classes and the exams when nothing read them before", async () => {
  saveTwoClasses()
  const insertMark = (uid: string, mark: "hidden" | "exam", value: unknown) =>
    clientOf(db).runSync(
      `INSERT INTO class_marks (key, class_uid, ${mark}) VALUES (?, ?, ?)`,
      `uid:${uid}`,
      uid,
      value as string,
    )
  insertMark("algebra", "hidden", 1)
  insertMark("physics", "exam", "forced")

  expect(readWidgetSnapshot().events).toEqual([
    expect.objectContaining({ uid: "physics", isExam: true }),
  ])
})

const CASES: [
  name: string,
  prepare: () => void | Promise<void>,
  expected: Partial<WidgetSnapshotV1["events"][number]>[],
][] = [
  [
    "plain classes",
    saveTwoClasses,
    [
      { uid: "algebra", title: "Algebra", location: "B12", color: "#112233" },
      { uid: "physics", title: "Physics", isExam: false },
    ],
  ],
  [
    "a hidden class",
    () => {
      saveTwoClasses()
      hideClass("algebra")
    },
    [{ uid: "physics" }],
  ],
  [
    "a hidden subject",
    () => {
      saveTwoClasses()
      hideSubject("Physics")
    },
    [{ uid: "algebra" }],
  ],
  [
    "a hidden subject with another name",
    async () => {
      saveTwoClasses()
      await rename("Physics", { customTitle: "Lab" })
      hideSubject("Physics")
    },
    [{ uid: "algebra" }],
  ],
  [
    "a subject with another name and an emoji",
    async () => {
      saveTwoClasses()
      await rename("Algebra", { customTitle: "Maths", emoji: "📐" })
    },
    [
      { uid: "algebra", title: "📐 Maths", color: "#112233" },
      { uid: "physics", title: "Physics" },
    ],
  ],
  [
    "a subject with another color",
    async () => {
      saveTwoClasses()
      await rename("Algebra", { customColor: "#1565C0" })
    },
    [
      { uid: "algebra", title: "Algebra", color: "#1565C0" },
      { uid: "physics", color: "#112233" },
    ],
  ],
  [
    "the exams of the school",
    () => {
      saveClass(10, { uid: "algebra", title: "Partiel Algebra" })
      saveClass(12, { uid: "physics", title: "Physics" })
    },
    [
      { uid: "algebra", isExam: true },
      { uid: "physics", isExam: false },
    ],
  ],
  [
    "the exams of the student",
    () => {
      saveClass(10, { uid: "algebra", title: "Partiel Algebra" })
      saveClass(12, { uid: "physics", title: "Physics" })
      saveClass(14, { uid: "english", title: "English" })
      setClassExam("algebra", "dismissed")
      setClassExam("physics", "forced")
      setSubjectExam(normalizeSubjectKey("English"), "forced")
    },
    [
      { uid: "algebra", isExam: false },
      { uid: "physics", isExam: true },
      { uid: "english", isExam: true },
    ],
  ],
  [
    "a subject that its new name makes an exam",
    async () => {
      saveTwoClasses()
      await rename("Algebra", { customTitle: "Partiel Algebra" })
    },
    [
      { uid: "algebra", isExam: true },
      { uid: "physics", isExam: false },
    ],
  ],
  [
    "a personal event, which nothing hides",
    () => {
      saveClass(10, { uid: "algebra", title: "Dentist" })
      saveEvents({ rows: [DENTIST], marks: [] })
      hideSubject("Dentist")
    },
    [{ uid: "dentist", kind: "personal", title: "Dentist", location: null }],
  ],
  [
    "the dates of an event that repeats",
    () => {
      saveTwoClasses()
      saveEvents(WEEKLY_SERIES)
    },
    [
      { uid: "algebra", kind: "synced" },
      { uid: "physics", kind: "synced" },
      { uid: "dentist", kind: "personal" },
      {
        title: "Basketball",
        kind: "personal",
        // 18:30 in Paris, after the change of hour.
        startsAt: Date.parse("2026-10-29T17:30:00.000Z"),
      },
    ],
  ],
  [
    "tasks, with one that is done",
    () => {
      saveTwoClasses()
      saveEvents({ rows: [DENTIST], marks: [] })
      insertOldTask("read", "algebra", 1)
      insertOldTask("write", "algebra", 2)
      insertOldTask("done", "algebra", 3)
      insertOldTask("card", "dentist", 1)
      clientOf(db).runSync(
        "UPDATE checklist_items SET is_checked = 1 WHERE uuid = 'done'",
      )
    },
    [
      { uid: "algebra", pendingTasksCount: 2 },
      { uid: "physics", pendingTasksCount: 0 },
      { uid: "dentist", pendingTasksCount: 1 },
    ],
  ],
  [
    "two calendars, with one that is not shown",
    () => {
      saveClass(10, { uid: "algebra", title: "Algebra" })
      saveClass(12, { uid: "physics", title: "Physics", calendarId: "cal-2" })
      db.update(userCalendars)
        .set({ visible: false })
        .where(eq(userCalendars.id, "cal-2"))
        .run()
    },
    [{ uid: "algebra" }],
  ],
  [
    "what a widget never shows",
    () => {
      saveTwoClasses()
      saveClass(14, { uid: "canceled", fields: '{"canceled":true}' })
      saveClass(15, {
        uid: "holiday",
        allDay: true,
        start: "2026-10-27T00:00:00.000Z",
        end: "2026-10-28T00:00:00.000Z",
      })
      saveClass(16, {
        uid: "next-month",
        start: "2026-11-26T08:00:00.000Z",
        end: "2026-11-26T09:00:00.000Z",
      })
    },
    [{ uid: "algebra" }, { uid: "physics" }],
  ],
  ["an empty calendar", () => undefined, []],
]

it.each(CASES)(
  "gives what an open app gives, for %s",
  async (_, prepare, expected) => {
    await prepare()
    await turn()

    const snapshot = readWidgetSnapshot()

    expect(snapshot.events).toEqual(
      expected.map((event) => expect.objectContaining(event) as object),
    )
    expect(snapshot).toEqual(await readFromHooks())
  },
)

it("gives what an open app gives, in the language and the time zone of the student", async () => {
  saveTwoClasses()
  setTimezonePreference("America/Montreal")
  await i18n.changeLanguage("fr")
  await turn()

  const snapshot = readWidgetSnapshot()

  expect(snapshot).toMatchObject({ locale: "fr", timeZone: "America/Montreal" })
  expect(snapshot).toEqual(await readFromHooks())
})

it("throws when the database cannot be read, and gives no empty widget", () => {
  saveTwoClasses()
  database.onExecute = (source) => {
    if (source.includes('from "user_calendars"')) throw new Error("busy")
  }
  expect(() => readWidgetSnapshot()).toThrow()
})
