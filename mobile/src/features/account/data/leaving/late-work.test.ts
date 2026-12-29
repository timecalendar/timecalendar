/** @jest-environment ./jest/node-environment.js */

import { renderHook } from "@testing-library/react-native"

import { setDataRemoval } from "@/config/data-removal"
import { upsert } from "@/features/calendar-sources/data/user-calendars"
import {
  resetCalendarSyncCoordinatorForTests,
  useSyncCalendars,
} from "@/features/calendar/data/sync/sync"
import { setIsActive } from "@/features/notifications/data/prefs"
import { notificationSyncRuntime } from "@/features/notifications/data/runtime-instance"
import { setSnapshot } from "@/features/widgets/data/native-bridge"
import { getString, remove, setString, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { secrets, widget } from "@/test-support/phone-stores"
import { createTestQueryClient } from "@/test-support/query-client"
import { refreshAnswer } from "@/test-support/refresh-answer"

import { eraseEverything } from "./leaving"
import { setPhoneSession } from "./phone-session"
import { endSessions, rememberSessionToEnd } from "./session-endings"

// A declaration: `jest.mock` calls it before the rest of this file runs.
function mockFakes() {
  return jest.requireActual<typeof import("@/test-support/phone-stores")>(
    "@/test-support/phone-stores",
  )
}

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
jest.mock("expo-secure-store", () => mockFakes().secureStore)
jest.mock("expo-notifications", () => mockFakes().notifications)
jest.mock("expo-image", () => mockFakes().image)
jest.mock("expo-file-system", () => mockFakes().fileSystem)
jest.mock(
  "../../../../../modules/schedule-widget",
  () => mockFakes().scheduleWidget,
)
jest.mock("../../../../../modules/legacy-migration-source", () => ({
  getLegacyMigrationSource: () =>
    Promise.reject(new Error("not the store app")),
}))
jest.mock("@/updates/restart-app", () => ({
  restartApp: () => Promise.resolve(),
}))

// What the app was doing when the student removed the data ends afterwards. The
// answers come when the test says so, and ignore that the request was cancelled:
// the worst phone.

const SESSION = {
  issuer: "https://login.example/realms/students",
  clientId: "timecalendar-mobile",
  refreshToken: "refresh-1",
}

type Call = {
  url: string
  body: string
  answer: (body?: unknown) => void
  fail: () => void
}

let calls: Call[] = []
let database: NodeExpoDatabase
const queries = createTestQueryClient()

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

async function callTo(path: string): Promise<Call> {
  for (let turn = 0; turn < 20; turn += 1) {
    const call = calls.find(({ url }) => url.endsWith(path))
    if (call) return call
    await settle()
  }
  throw new Error(`No request to ${path}`)
}

const filledTables = () =>
  Object.entries(dump(database))
    .filter(([, rows]) => rows.length > 0)
    .map(([name]) => name)

const studentKeys = () =>
  [
    STORAGE_KEYS.notificationRegisteredToken,
    STORAGE_KEYS.notificationSyncDirty,
    STORAGE_KEYS.notificationSyncGeneration,
    STORAGE_KEYS.schoolId,
  ].filter((key) => getString(key) !== undefined)

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  calls = []
  setDataRemoval("none")
  database.sqlite.exec("PRAGMA query_only = OFF")
  clearAppDatabase(database)
  for (const key of Object.values(STORAGE_KEYS)) remove(key)
  secrets.clear()
  resetCalendarSyncCoordinatorForTests()
  jest.spyOn(globalThis, "fetch").mockImplementation(
    (url, init) =>
      new Promise((resolve, reject) => {
        calls.push({
          url: String(url),
          body: String(init?.body),
          answer: (body) =>
            resolve(
              new Response(body === undefined ? null : JSON.stringify(body), {
                status: 200,
              }),
            ),
          fail: () => reject(new TypeError("Network request failed")),
        })
      }),
  )
})

afterEach(() => {
  queries.clear()
  notificationSyncRuntime.dispose()
  jest.restoreAllMocks()
})

it("a timetable that arrives after the removal writes nothing", async () => {
  await upsert({
    id: "cal-1",
    token: "tok-1",
    name: "Maths",
    schoolName: undefined,
    schoolId: undefined,
    lastUpdatedAt: new Date(),
    createdAt: new Date(),
    visible: true,
  })
  const { result } = await renderHook(() => useSyncCalendars(), {
    wrapper: queries.wrapper,
  })
  const syncing = result.current.sync()
  const call = await callTo("/v1/calendars/sync")

  await eraseEverything()
  call.answer(
    refreshAnswer([
      {
        calendar: { id: "cal-1", token: "tok-1", name: "A new name" },
        events: [
          {
            type: "cm",
            color: "#1E88E5",
            groupColor: "#0D47A1",
            uid: "ev-1",
            title: "Algorithms",
            startsAt: "2027-01-16T09:00:00.000Z",
            endsAt: "2027-01-16T10:30:00.000Z",
            location: "A1",
            allDay: false,
            description: null,
            teachers: [],
            tags: [],
            fields: {},
            exportedAt: "2027-01-15T08:00:00.000Z",
          },
        ],
      },
    ]),
  )

  await expect(syncing).resolves.toEqual({
    status: "failed",
    reason: "event-write",
  })
  expect(filledTables()).toEqual([])
})

it("a widget refresh that ends after the removal draws nothing", async () => {
  await setSnapshot('{"events":["Maths"]}')
  expect(widget.snapshot).not.toBeNull()
  await eraseEverything()
  await setSnapshot('{"events":["Maths"]}')
  expect(widget.snapshot).toBeNull()
})

it("an alert registration that ends after the removal writes nothing, and is ended on the server", async () => {
  setIsActive(true)
  notificationSyncRuntime.updatePermission("authorized")
  notificationSyncRuntime.updateCalendars({
    calendars: [{ id: "cal-1" }],
    ready: true,
    revision: "1",
  })
  notificationSyncRuntime.start()
  const registration = await callTo("/notification-subscription")
  const { clientGeneration } = JSON.parse(registration.body) as {
    clientGeneration: number
  }

  await eraseEverything()
  registration.answer()
  await settle()
  expect(studentKeys()).toEqual([])

  // The app starts again, with a network.
  setDataRemoval("none")
  calls = []
  notificationSyncRuntime.updatePermission("denied")
  notificationSyncRuntime.start()
  const end = await callTo("/notification-subscription/unsubscribe")
  // The same generation: the server then refuses the late registration too.
  expect(JSON.parse(end.body)).toEqual({
    fcmToken: "fcm-token",
    clientGeneration,
  })
  end.answer()
  await settle()
  expect(getString(STORAGE_KEYS.notificationRegistrationToEnd)).toBeUndefined()
})

it("a setting saved after the removal is not kept", async () => {
  await eraseEverything()
  setString(STORAGE_KEYS.schoolId, "school-1")
  expect(studentKeys()).toEqual([])
})

it("offline, the session ends on the server at the next connection, without the data", async () => {
  let session: typeof SESSION | null = SESSION
  setPhoneSession({
    forget: () => {
      session = null
      return rememberSessionToEnd(SESSION)
    },
    getSignIn: () => null,
    isSaving: () => false,
    whenSaved: () => Promise.resolve(),
  })
  await eraseEverything()
  expect(session).toBeNull()
  expect(calls).toEqual([])

  setDataRemoval("none")
  const offline = endSessions()
  const first = await callTo("/protocol/openid-connect/revoke")
  first.fail()
  await offline
  expect(secrets.size).toBe(1)

  calls = []
  const online = endSessions()
  const second = await callTo("/protocol/openid-connect/revoke")
  expect(second.url).toBe(
    "https://login.example/realms/students/protocol/openid-connect/revoke",
  )
  expect(second.body).toBe(
    "client_id=timecalendar-mobile&token=refresh-1&token_type_hint=refresh_token",
  )
  second.answer()
  await online
  expect(secrets.size).toBe(0)
})
