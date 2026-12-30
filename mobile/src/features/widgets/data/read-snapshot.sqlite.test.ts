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
import { addTask } from "@/features/event-checklists/data"
import { setTimezonePreference } from "@/features/settings/prefs"
import { saveSubjectOverride } from "@/features/subject-customization/data"
import { buildWatchDocument } from "@/features/watch/data/build-document"
import { readWatchTimetable } from "@/features/watch/data/read-timetable"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  clientOf,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  holdChanges,
  type NodeExpoDatabase,
} from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  saveEvents,
} from "@/test-support/task-database"
import { expectWatchDocument } from "@/test-support/watch-document"
import { DENTIST, WEEKLY_SERIES } from "@/test-support/weekly-series"

import { WIDGET_PUBLISH_DEBOUNCE_MS } from "./publisher"
import { readWidgetSnapshot } from "./read-snapshot"
import { createSharedTimetableSnapshot } from "./shown-events"
import type { WidgetSnapshotV1 } from "./snapshot"
import { useWidgetSnapshotSync } from "./use-widget-snapshot-sync"

// The widgets of an open app, the read without React and the document of the watch, on
// the same real database and from one table of cases.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))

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

/** Runs `read` while the database has not told its changes yet, as on a phone. */
function beforeTheChangesAreTold<T>(read: () => T): T {
  const tell = holdChanges()
  try {
    return read()
  } finally {
    tell()
  }
}

/** An open app: `published` gives each snapshot that its widgets got. */
async function openApp() {
  const setSnapshot = jest.fn((_json: string) => Promise.resolve())
  const { unmount } = await renderHook(() =>
    useWidgetSnapshotSync({ sink: { setSnapshot } }),
  )
  const settle = () =>
    act(() => jest.advanceTimersByTimeAsync(WIDGET_PUBLISH_DEBOUNCE_MS * 2))
  await settle()
  const published = () =>
    setSnapshot.mock.calls.map(([json]) => JSON.parse(json) as WidgetSnapshotV1)
  return { published, settle, unmount }
}

/** What an open app gives to its widgets. */
async function readFromHooks(): Promise<WidgetSnapshotV1> {
  const app = await openApp()
  await app.unmount()
  expect(app.published()).toHaveLength(1)
  return app.published()[0]!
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
  "gives to the watch the classes, names, colors, exams and tasks of the widgets, for %s",
  async (_, prepare) => {
    await prepare()
    await turn()

    const { events } = readWidgetSnapshot()
    const document = buildWatchDocument(readWatchTimetable(NOW), {
      revision: 1,
    })

    expectWatchDocument(document)
    expect(
      document.events.map(({ startsAt, endsAt, teachers: _t, ...event }) => ({
        ...event,
        startsAt: Date.parse(startsAt),
        endsAt: Date.parse(endsAt),
      })),
    ).toEqual(
      events.map(({ pendingTasksCount, kind: _k, path: _p, ...event }) => ({
        ...event,
        tasksLeft: pendingTasksCount,
      })),
    )
  },
)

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

it.each([
  [
    "on its new day when it is moved",
    "2026-10-19T05:00:00.000Z",
    [
      // Not Thursday 22, at the same hour.
      { title: "Basketball", startsAt: Date.parse("2026-10-23T16:30:00.000Z") },
    ],
  ],
  // From Monday 2 to Monday 9: the practice of Thursday 5 is the only one.
  ["nowhere when it is removed", "2026-11-02T05:00:00.000Z", []],
])("gives a date of an event that repeats %s", async (_, monday, expected) => {
  jest.setSystemTime(new Date(monday))
  saveEvents(WEEKLY_SERIES)
  await turn()

  const snapshot = readWidgetSnapshot()

  expect(snapshot.events).toEqual(
    expected.map((event) => expect.objectContaining(event) as object),
  )
  expect(snapshot).toEqual(await readFromHooks())
})

it("hides a class at once, also when the marks could not be read after the edit", () => {
  saveTwoClasses()
  let isWritten = false
  database.onExecute = (source) => {
    if (source.startsWith('insert into "class_marks"')) isWritten = true
    else if (isWritten && source.includes('from "class_marks"'))
      throw new Error("busy")
  }
  hideClass("algebra")
  expect(isWritten).toBe(true)

  expect(() => readWidgetSnapshot()).toThrow()

  database.onExecute = undefined
  expect(readWidgetSnapshot().events).toEqual([
    expect.objectContaining({ uid: "physics" }),
  ])
})

it("counts a new task before the database tells it", async () => {
  saveTwoClasses()
  await turn()
  readWidgetSnapshot()

  const { events } = beforeTheChangesAreTold(() => {
    addTask("algebra", "Read")
    return readWidgetSnapshot()
  })

  expect(events).toMatchObject([
    { uid: "algebra", pendingTasksCount: 1 },
    { uid: "physics", pendingTasksCount: 0 },
  ])
})

it("keeps the marks and the tasks of a class that the school made again, before the database tells it", async () => {
  saveTwoClasses()
  addTask("algebra", "Read")
  setClassExam("algebra", "forced")
  hideClass("physics")
  await turn()
  await readFromHooks()

  const { events } = beforeTheChangesAreTold(() => {
    db.delete(calendarEvents).run()
    saveClass(10, { uid: "algebra-2", title: "Algebra" })
    saveClass(12, { uid: "physics-2", title: "Physics" })
    return readWidgetSnapshot()
  })

  expect(events).toMatchObject([
    { uid: "algebra-2", pendingTasksCount: 1, isExam: true },
  ])
})

it("gives at once what an app that was already open gives after the changes", async () => {
  saveTwoClasses()
  saveClass(14, { uid: "english", title: "English" })
  addTask("physics", "Report")
  await turn()
  const app = await openApp()

  // The screens hear of a mark at once, and of the rest a moment later.
  const snapshot = await act(() =>
    beforeTheChangesAreTold(() => {
      hideClass("algebra")
      setClassExam("physics", "forced")
      addTask("physics", "Read")
      saveEvents({ rows: [DENTIST], marks: [] })
      db.update(calendarEvents)
        .set({ location: "C7" })
        .where(eq(calendarEvents.uid, "english"))
        .run()
      return readWidgetSnapshot()
    }),
  )
  await app.settle()

  expect(snapshot.events).toMatchObject([
    { uid: "physics", pendingTasksCount: 2, isExam: true },
    { uid: "english", location: "C7" },
    { uid: "dentist" },
  ])
  expect(app.published().length).toBeGreaterThan(1)
  expect(app.published().at(-1)).toEqual({
    ...snapshot,
    generatedAt: expect.any(Number) as number,
  })
  await app.unmount()
})

it("shares one timetable load across widget and watch reads when given a shared snapshot", () => {
  saveTwoClasses()
  addTask("algebra", "Read")
  hideClass("physics")

  const expectedWidget = readWidgetSnapshot(NOW)
  const expectedWatch = readWatchTimetable(NOW)

  let fullTableLoads = 0
  database.onExecute = (source) => {
    if (/from\s+"calendar_events"/i.test(source) && /order by/i.test(source)) {
      fullTableLoads += 1
    }
  }
  const shared = createSharedTimetableSnapshot()
  const actualWidget = readWidgetSnapshot(NOW, shared)
  const actualWatch = readWatchTimetable(NOW, shared)
  database.onExecute = undefined

  expect(fullTableLoads).toBe(1)
  expect(actualWidget).toEqual({
    ...expectedWidget,
    generatedAt: actualWidget.generatedAt,
  })
  expect(actualWatch).toEqual(expectedWatch)
})

it("invalidates a shared snapshot when a timetable table changes before the watch reads", () => {
  saveTwoClasses()

  const shared = createSharedTimetableSnapshot()
  const before = readWidgetSnapshot(NOW, shared)
  expect(before.events.map(({ uid }) => uid)).toEqual(["algebra", "physics"])
  expect(shared.isFresh()).toBe(true)

  // A newer change lands after the widget snapshot was taken.
  hideClass("algebra")
  addTask("physics", "Read")
  expect(shared.isFresh()).toBe(false)

  const watchTimetable = readWatchTimetable(NOW, shared)
  expect(watchTimetable.events.map(({ id }) => id)).toEqual(["physics"])
  expect(watchTimetable.checklistProgress.get("physics")).toEqual({
    completed: 0,
    total: 1,
    isComplete: false,
  })
})
