/** @jest-environment ./jest/node-environment.js */
/* eslint-disable @typescript-eslint/no-require-imports -- each launch loads the app again */
import {
  byteChunks,
  encodeLines,
  FIXTURE_CALENDAR,
  FIXTURE_CHECKLIST,
  FIXTURE_EVENT,
  fixtureSource,
  legacyLine,
} from "@/test-support/legacy-fixtures"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

// A student of the Flutter app installs this one over it. The real first steps of the
// app run on the real database, then the timetable arrives, then the app starts again.
// The snapshot is all that the student has at each step: a change in it is a change of
// what the live users of the old app keep.

const mockPhone: {
  database?: NodeExpoDatabase
  settings: Map<string, string | number | boolean>
  readOldFile: () => AsyncIterable<Uint8Array>
} = { settings: new Map(), readOldFile: () => byteChunks("") }
const mockSource = fixtureSource()
let mockIds = 0

jest.mock("expo-sqlite", () => {
  const actual = jest.requireActual<
    typeof import("@/test-support/node-expo-sqlite")
  >("@/test-support/node-expo-sqlite")
  return {
    ...actual,
    openDatabaseSync: () => (mockPhone.database ??= actual.openDatabaseSync()),
  }
})
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("react-native-mmkv", () => {
  const { settings } = mockPhone
  const read = (key: string) => settings.get(key)
  return {
    createMMKV: () => ({
      contains: (key: string) => settings.has(key),
      getAllKeys: () => [...settings.keys()],
      getBoolean: read,
      getNumber: read,
      getString: read,
      remove: (key: string) => settings.delete(key),
      set: (key: string, value: string | number | boolean) =>
        void settings.set(key, value),
    }),
  }
})
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    `20000000-0000-4000-8000-${String((mockIds += 1)).padStart(12, "0")}`,
}))
jest.mock("expo-application", () => ({
  applicationId: "fr.samuelprak.timecalendar",
  nativeApplicationVersion: "4.0.0",
  nativeBuildVersion: "200",
}))
jest.mock("@/features/legacy-migration/data/native-source", () => ({
  getLegacyMigrationSource: () => Promise.resolve(mockSource),
  readLegacyBytes: () => mockPhone.readOldFile(),
}))

const calendar = (index: number, fields: object = {}) => {
  const id = `10000000-0000-4000-8000-00000000000${index}`
  return legacyLine("user_calendars", id, {
    ...FIXTURE_CALENDAR,
    id,
    token: `token-${index}`,
    name: `Calendar ${index}`,
    visible: true,
    lastUpdatedAt: "2026-12-20T08:00:00.000Z",
    ...fields,
  })
}
const event = (uid: string, fields: object = {}) =>
  legacyLine("personal_events", uid, {
    ...FIXTURE_EVENT,
    uid,
    title: `Event ${uid}`,
    startsAt: "2026-12-31T10:00:00.000Z",
    endsAt: "2026-12-31T11:00:00.000Z",
    ...fields,
  })
const task = (
  uuid: string,
  eventUid: string,
  order: number,
  fields: object = {},
) =>
  legacyLine("checklist_items", uuid, {
    ...FIXTURE_CHECKLIST,
    uuid,
    eventUid,
    content: `Task ${uuid}`,
    isChecked: false,
    order,
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-02T12:00:00.000Z",
    deletedAt: null,
    ...fields,
  })

const STUDENT = [
  { version: 3, sembast: 1 },
  calendar(1, { schoolId: "school", schoolName: "Université" }),
  calendar(2, { visible: false, schoolName: null }),
  // A link that the QR menu imported without asking for a name.
  calendar(3, { name: "" }),
  event("dentist", { location: "Rue de la Paix", description: "Bring\nit 🦉" }),
  event("empty", { location: "", description: null, color: "#aAbBcC" }),
  event(" padded "),
  // Ordered as the student left them, not as they were written.
  task("b", "maths-1", 1),
  task("a", "maths-1", 0, { isChecked: true }),
  task("c", "maths-1", 5),
  // The old app could give one place to two tasks.
  task("e", "physics-1", 0),
  task("d", "physics-1", 0),
  task("on-hidden", "hidden-1", 0),
  task("on-gone", "gone-1", 0),
  task("on-event-2", "dentist", 1),
  task("on-event-1", "dentist", 0, { createdAt: null, updatedAt: null }),
  task("on-padded", " padded ", 0),
  task("removed", "maths-1", 9, { deletedAt: "2026-12-03T12:00:00.000Z" }),
  legacyLine("hidden_events", 1, {
    uidHiddenEvents: ["hidden-1", "never-seen"],
    namedHiddenEvents: ["Chimie TD", " chimie td", "Sport"],
  }),
  legacyLine("calendar_events", "cache", { title: "NOT_IMPORTED" }),
  legacyLine("calendar_logs", "cache", { text: "NOT_IMPORTED" }),
]

/**
 * Data as large as the packs of `app/tool/migration_seed.dart`, that the rehearsals use on
 * devices. The values are not the same.
 */
function seedPack(size: {
  calendars: number
  events: number
  tasks: number
  hiddenUids: number
  hiddenNames: number
}) {
  const list = <T>(count: number, make: (index: number) => T): T[] =>
    Array.from({ length: count }, (_, index) => make(index))
  const day = (index: number, hour: number) =>
    new Date(Date.UTC(2026, 9, 4 + index, hour)).toISOString()
  return [
    { version: 3, sembast: 1 },
    ...list(size.calendars, (index) =>
      calendar(index, {
        schoolName: index === 0 ? null : "Synthetic school",
        schoolId: index === 0 ? null : "synthetic-school",
        visible: index !== 2,
      }),
    ),
    ...list(size.events, (index) =>
      event(`event-${index}`, {
        startsAt: day(index, 9),
        endsAt: day(index, 10),
      }),
    ),
    ...list(size.tasks, (index) =>
      task(
        `task-${index}`,
        index % 2 === 0 ? `event-${index % size.events}` : "maths-1",
        index,
        { isChecked: index % 2 === 0 },
      ),
    ),
    legacyLine("hidden_events", 1, {
      uidHiddenEvents: list(size.hiddenUids, (index) => `hidden-${index}`),
      namedHiddenEvents: list(size.hiddenNames, (index) => `Subject ${index}`),
    }),
  ]
}

/** The app is killed and opened again: nothing stays in memory. */
async function launch() {
  jest.resetModules()
  // The import waits until the student looks at the app.
  const { AppState } = require("react-native") as typeof import("react-native")
  AppState.currentState = "active"
  const { importStudentData, initializeSchema } =
    require("@/startup") as typeof import("@/startup")
  await initializeSchema()
  await importStudentData()
}

async function receiveTimetable() {
  const { commitSync } =
    require("@/features/calendar/data/sync/repository") as typeof import("@/features/calendar/data/sync/repository")
  const { db, userCalendars } = require("@/db") as typeof import("@/db")
  const held = db.select().from(userCalendars).all()
  const calendarId = held[0]!.id
  const tokens = new Set(held.map(({ token }) => token))
  const lesson = (uid: string, title: string, hour: number, day = 5) => ({
    uid,
    title,
    color: "#112233",
    groupColor: "#112233",
    startsAt: new Date(Date.UTC(2027, 0, day, hour)).toISOString(),
    endsAt: new Date(Date.UTC(2027, 0, day, hour + 1)).toISOString(),
    exportedAt: "2026-12-24T00:00:00.000Z",
    allDay: false,
    teachers: "[]",
    tags: "[]",
    type: "cm",
    userCalendarId: calendarId,
  })
  await commitSync(
    [
      lesson("maths-1", "Maths CM", 8),
      lesson("physics-1", "Physique", 9),
      lesson("hidden-1", "Anglais", 10),
      lesson("hidden-2", "Anglais", 10, 6),
      lesson("chemistry-1", "Chimie TD", 11),
      lesson("subject-1", "Subject 1", 12),
    ],
    {
      received: new Set(held.map(({ id }) => id)),
      found: tokens,
      missing: new Set(),
    },
  )
}

const toLines = (values: readonly unknown[]) =>
  values.map((value) => JSON.stringify(value))

/** All that the student has, a line for each thing, without how the app stores it. */
async function readPhone() {
  const { db, classEventId, calendarEvents, personalEvents, syncStorage, sql } =
    require("@/db") as typeof import("@/db")
  const { loadTasksOfNow } =
    require("@/features/event-checklists/data/tasks") as typeof import("@/features/event-checklists/data/tasks")
  const { getMarkBook } =
    require("@/features/class-marks/data") as typeof import("@/features/class-marks/data")
  const { hidden, exams } = getMarkBook()
  return {
    calendars: toLines(
      db.all(sql`
      select id, token, name, server_name, school_id, school_name, visible,
        created_at, last_updated_at, awaiting_classes, unavailable_since
      from user_calendars order by id`),
    ),
    events: toLines(
      db.select().from(personalEvents).orderBy(personalEvents.uid).all(),
    ),
    classes: toLines(
      db.select({ id: classEventId }).from(calendarEvents).all(),
    ),
    tasks: toLines(
      loadTasksOfNow().tasks.map(({ item, place, position }) => ({
        ...item,
        place,
        position,
      })),
    ),
    marks: toLines([hidden, exams]),
    settings: toLines(
      [...mockPhone.settings]
        // A counter of the refresh, which says nothing of the student.
        .filter(([key]) => key !== "calendarSync.dbGeneration")
        .toSorted(([a], [b]) => (a < b ? -1 : 1)),
    ),
    /** What an account would receive. */
    account: toLines(
      (await syncStorage.read("all")).records.toSorted((a, b) =>
        `${a.kind}/${a.record}` < `${b.kind}/${b.record}` ? -1 : 1,
      ),
    ),
    import: toLines(
      db.all(sql`
      select state, terminal_outcome, counters_json, error_codes_json
      from legacy_migration_run`),
    ),
  }
}

beforeEach(() => {
  delete mockPhone.database
  mockPhone.settings.clear()
  mockIds = 0
  jest.useFakeTimers({
    now: new Date("2026-12-24T09:00:00Z"),
    doNotFake: ["setTimeout", "setImmediate", "nextTick", "queueMicrotask"],
  })
})
afterEach(() => jest.useRealTimers())

it.each([
  ["a student", STUDENT],
  [
    "SEED-A",
    seedPack({
      calendars: 1,
      events: 5,
      tasks: 5,
      hiddenUids: 1,
      hiddenNames: 1,
    }),
  ],
  [
    "SEED-B",
    seedPack({
      calendars: 3,
      events: 60,
      tasks: 134,
      hiddenUids: 21,
      hiddenNames: 6,
    }),
  ],
])("keeps all that %s had in the old app", async (_name, lines) => {
  mockPhone.readOldFile = () => byteChunks(encodeLines(lines), 4096)

  await launch()
  const imported = await readPhone()
  expect(imported).toMatchSnapshot("after the import")

  await launch()
  expect(await readPhone()).toEqual(imported)

  await receiveTimetable()
  const refreshed = await readPhone()
  expect(refreshed).toMatchSnapshot("after the first refresh")

  await launch()
  expect(await readPhone()).toEqual(refreshed)
})
