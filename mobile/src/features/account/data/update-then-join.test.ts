/** @jest-environment ./jest/node-environment.js */
import {
  type CalendarOnServer,
  type LocalRecord,
} from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { legacyMigrationRepository, newId, syncStorage } from "@/db"
import { startClassMarks } from "@/features/class-marks/data"
import { saveTaskOwnersAtStart } from "@/features/event-checklists/data"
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

// A phone full of data takes this version over the old Flutter app, then its student signs in. All of it reaches the account, and a second phone.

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
async function startUpdatedApp(): Promise<AppUnderTest> {
  saveTaskOwnersAtStart()
  await importOldApp()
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

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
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

it("gives everything of the old app to the account after the update", async () => {
  const app = await startUpdatedApp()
  const before = await readPhone()
  expect(countKinds(before)).toEqual({
    calendar: 5,
    personalEvent: 200,
    task: 500,
    classMark: 40,
    // The names that the old app hid are subjects.
    subject: 60,
  })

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
})

// Case 13 of docs/projects/cloud-sync/edge-cases.md.
it("waits for the import of the old app, with a sentence", async () => {
  saveTaskOwnersAtStart()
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
