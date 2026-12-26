/** @jest-environment ./jest/node-environment.js */
import {
  type CalendarOnServer,
  type LocalRecord,
} from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { db, legacyMigrationRepository, newId, syncStorage } from "@/db"
import migrations from "@/db/migrations/migrations"
import { saveSubscriptionsAtStart } from "@/features/calendar-sources/data/user-calendars/repository"
import { startClassMarks } from "@/features/class-marks/data"
import {
  saveTaskOwnersAtStart,
  saveTaskPositionsAtStart,
} from "@/features/event-checklists/data"
import { createLegacyImporter } from "@/features/legacy-migration/data/engine"
import { withRecordImport } from "@/features/legacy-migration/data/record-import"
import { isLegacyMigrationPending } from "@/features/legacy-migration/data/runtime"
import { withTaskImport } from "@/features/legacy-migration/data/task-import"
import { remove, STORAGE_KEYS } from "@/storage"
import { migrationNativeStore } from "@/storage/migration-participants"
import {
  type AppUnderTest,
  openApp,
  readDisk,
  writeDisk,
} from "@/test-support/account-phone"
import {
  type AccountServers,
  createAccountServers,
  type Student,
} from "@/test-support/account-servers"
import {
  clearAppDatabase,
  migrateAppDatabase,
  migrationsUpTo,
} from "@/test-support/app-database"
import {
  byteChunks,
  encodeLines,
  FIXTURE_CALENDAR,
  FIXTURE_CHECKLIST,
  FIXTURE_EVENT,
  fixtureSource,
  legacyLine,
} from "@/test-support/legacy-fixtures"
import { resetLoginServer } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { eraseIdentity } from "./session/identity"

// A phone full of data takes this version, over an older build or over the old Flutter
// app, then its student signs in. All of it reaches the account, and a second phone.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock("expo-application", () => ({
  ...jest.requireActual<object>("expo-application"),
  applicationId: "fr.samuelprak.timecalendar",
}))
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)

const AT = "2026-06-14T09:00:00.000Z"
const END = "2026-06-14T11:00:00.000Z"
const CALENDARS = 5
const EVENTS = 200
const TASKS = 500
const SUBJECTS = 60
const HIDDEN = 40

const indexes = (count: number) =>
  Array.from({ length: count }, (_, index) => index)
const calendarId = (index: number) =>
  `10000000-0000-4000-8000-00000000000${index}`
const eventId = (index: number) =>
  index < 5 ? ` pers-${index} ` : `pers-${index}`
/** Half of the tasks are on a personal event, the others on a class. */
const ownerOf = (index: number) =>
  index % 2 === 0 ? eventId(index % EVENTS) : `class-${index % 50}`

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student

/** By the SQL of that build, on a class that is still in the timetable. */
async function fillOlderBuild(): Promise<void> {
  await migrateAppDatabase(db, migrationsUpTo(8))
  database.withTransactionSync(() => {
    for (const index of indexes(CALENDARS))
      database.runSync(
        `INSERT INTO user_calendars
         (id, token, name, school_name, visible, created_at, last_updated_at)
         VALUES (?, ?, ?, 'School', ?, ?, ?)`,
        calendarId(index),
        `token-${index}`,
        `Calendar ${index}`,
        index % 2,
        AT,
        AT,
      )
    for (const index of indexes(50))
      database.runSync(
        `INSERT INTO calendar_events
         (uid, title, color, group_color, starts_at, ends_at, exported_at, all_day,
          teachers, tags, type, user_calendar_id)
         VALUES (?, 'Maths', '#112233', '#112233', ?, ?, ?, 0, '[]', '[]', 'cm', ?)`,
        `class-${index}`,
        AT,
        END,
        AT,
        calendarId(0),
      )
    for (const index of indexes(EVENTS))
      database.runSync(
        `INSERT INTO personal_events
         (uid, title, color, starts_at, ends_at, exported_at, location, description)
         VALUES (?, ?, '#E91E63', ?, ?, ?, NULL, 'Notes')`,
        eventId(index),
        `Event ${index}`,
        AT,
        END,
        AT,
      )
    for (const index of indexes(TASKS))
      database.runSync(
        `INSERT INTO checklist_items
         (uuid, event_uid, content, is_checked, "order", created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        `task-${index}`,
        ownerOf(index),
        `Task ${index}`,
        index % 3 === 0 ? 1 : 0,
        index,
        AT,
        AT,
      )
    for (const index of indexes(SUBJECTS))
      database.runSync(
        `INSERT INTO subject_overrides
         (normalized_key, raw_title, custom_title, custom_color, emoji, note, updated_at)
         VALUES (?, ?, ?, '#1565C0', NULL, 'Room 3', ?)`,
        `ue${index}`,
        `UE${index}`,
        `Subject ${index}`,
        AT,
      )
  })
}

const readOldFile = () =>
  byteChunks(
    encodeLines([
      { version: 3, sembast: 1 },
      ...indexes(CALENDARS).map((index) =>
        legacyLine("user_calendars", calendarId(index), {
          ...FIXTURE_CALENDAR,
          id: calendarId(index),
          token: `token-${index}`,
          name: `Calendar ${index}`,
        }),
      ),
      ...indexes(EVENTS).map((index) =>
        legacyLine("personal_events", `pers-${index}`, {
          ...FIXTURE_EVENT,
          uid: `pers-${index}`,
          title: `Event ${index}`,
        }),
      ),
      ...indexes(TASKS).map((index) =>
        legacyLine("checklist_items", `task-${index}`, {
          ...FIXTURE_CHECKLIST,
          uuid: `task-${index}`,
          eventUid: ownerOf(index).trim(),
          content: `Task ${index}`,
          order: index,
          deletedAt: null,
        }),
      ),
      legacyLine("hidden_events", 3, {
        uidHiddenEvents: indexes(HIDDEN).map((index) => `class-${index}`),
        namedHiddenEvents: indexes(SUBJECTS).map((index) => `UE${index}`),
      }),
    ]),
    4096,
  )

/** The import of the file of the old app, that this version runs at its start. */
const createImport = (read: () => AsyncIterable<Uint8Array>) =>
  createLegacyImporter({
    repository: withTaskImport(withRecordImport(legacyMigrationRepository)),
    native: migrationNativeStore,
    eligible: () => true,
    discover: () => Promise.resolve(fixtureSource()),
    read,
    now: () => new Date(AT),
    newId,
    release: {
      platform: "android",
      targetAppVersion: "4.0.0",
      targetBuild: "200",
      osMajorVersion: 35,
    },
  })
const importOldApp = createImport(readOldFile)

/** What the root layout does before the first screen. */
async function startUpdatedApp(isFromOldApp: boolean): Promise<AppUnderTest> {
  await migrateAppDatabase()
  saveTaskOwnersAtStart()
  saveTaskPositionsAtStart()
  saveSubscriptionsAtStart()
  if (isFromOldApp) await importOldApp()
  startClassMarks()
  return openApp()
}

const settle = () => jest.advanceTimersByTimeAsync(10_000)

type Shown = Pick<LocalRecord, "kind" | "record" | "fields">
const toShown = (records: readonly Shown[]) =>
  records
    .map(({ kind, record, fields }) => ({ kind, record, fields }))
    .sort((a, b) =>
      `${a.kind}/${a.record}` < `${b.kind}/${b.record}` ? -1 : 1,
    )
const readPhone = async () => toShown((await syncStorage.read("all")).records)

const countKinds = (records: readonly Shown[]) => {
  const counts: Record<string, number> = {}
  for (const { kind } of records) counts[kind] = (counts[kind] ?? 0) + 1
  return counts
}

/** Another phone, without any data, of the same student. */
async function readSecondPhone() {
  const first = readDisk(database)
  clearAppDatabase(database)
  resetLoginServer()
  eraseIdentity()
  const app = await openApp()
  await app.signIn(lea)
  await settle()
  expect(app.joining.getState().step).toBe("done")
  const shown = await readPhone()
  app.stop()
  writeDisk(database, first)
  return shown
}

beforeEach(() => {
  // The app logs each request in development.
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  for (const key of Object.values(STORAGE_KEYS)) remove(key)
  resetLoginServer()
  eraseIdentity()
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  for (const index of indexes(CALENDARS)) {
    const calendar: CalendarOnServer = {
      id: calendarId(index),
      token: `token-${index}`,
      name: `Calendar ${index}`,
      schoolName: "School",
      schoolId: null,
      lastUpdatedAt: AT,
      createdAt: AT,
    }
    servers.model.addCalendar(`address-${index}`, calendar)
  }
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
})
afterEach(() => jest.useRealTimers())

// In this order: the file has one database, and it cannot lose a migration.
it.each([
  [
    "an older build",
    false,
    { calendar: 5, personalEvent: 200, task: 500, subject: 60 },
  ],
  [
    "the old Flutter app",
    true,
    // The names that the old app hid are subjects.
    { calendar: 5, personalEvent: 200, task: 500, classMark: 40, subject: 60 },
  ],
])(
  "gives everything to the account after an update from %s",
  async (_name, isFromOldApp, counts) => {
    if (isFromOldApp) clearAppDatabase(database)
    else {
      database = await migrateAppDatabase(db, migrationsUpTo(8))
      expect(migrations.journal.entries.length).toBeGreaterThan(8)
      await fillOlderBuild()
    }
    const app = await startUpdatedApp(isFromOldApp)
    const before = await readPhone()
    expect(countKinds(before)).toEqual(counts)

    await app.signIn(lea)
    await settle()
    expect(app.joining.getState().step).toBe("ask")
    app.joining.answer("add")
    await settle()
    expect(app.joining.getState().step).toBe("done")
    app.joining.leave()
    await settle()

    expect(await readPhone()).toEqual(before)
    const { queue } = await syncStorage.read([])
    expect(queue).toEqual([])
    const inAccount = toShown(
      servers.model.read(lea.identity.person) as readonly Shown[],
    )
    expect(inAccount).toEqual(before)
    app.stop()
    expect(await readSecondPhone()).toEqual(before)
  },
)

// Case 13 of docs/projects/cloud-sync/edge-cases.md.
it("waits for the import of the old app, with a sentence", async () => {
  clearAppDatabase(database)
  saveTaskOwnersAtStart()
  saveTaskPositionsAtStart()
  saveSubscriptionsAtStart()
  let goOn = () => {}
  const isReadable = new Promise<void>((resolve) => (goOn = resolve))
  const imported = createImport(async function* () {
    await isReadable
    yield* readOldFile()
  })()
  await jest.advanceTimersByTimeAsync(0)
  expect(isLegacyMigrationPending()).toBe(true)

  const app = await openApp()
  await app.signIn(lea)
  await settle()
  expect(app.joining.getState()).toMatchObject({
    step: "failed",
    reason: "importPending",
  })
  // Nothing went up, and the account did not start with a part of the data.
  expect(servers.requests).toEqual([])

  goOn()
  await imported
  expect(isLegacyMigrationPending()).toBe(false)
  const before = await readPhone()
  app.joining.retry()
  await settle()
  expect(app.joining.getState().step).toBe("ask")
  app.joining.answer("add")
  await settle()
  expect(app.joining.getState().step).toBe("done")
  expect(await readPhone()).toEqual(before)
  expect(
    toShown(servers.model.read(lea.identity.person) as readonly Shown[]),
  ).toEqual(before)
  app.stop()
})
