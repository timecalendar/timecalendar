/** @jest-environment ./jest/node-environment.js */
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { checklistItems, db, personalEvents, syncStorage } from "@/db"
import { reorderTasks } from "@/features/event-checklists/data"
import { type AppUnderTest, openApp } from "@/test-support/account-phone"
import {
  type AccountServers,
  createAccountServers,
  type Student,
} from "@/test-support/account-servers"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { resetLoginServer } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { applyToPhone } from "@/test-support/sync-memory"
import {
  insertOldTask,
  insertPersonalEvent,
} from "@/test-support/task-database"

import { putBackCopy } from "./leaving"
import { eraseIdentity } from "./session/identity"

// The copy set aside: the real session, engine and storage of a phone, and the rules of
// the server.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)

const EVENT = "dentist"

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student
let tom: Student

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  jest.spyOn(console, "error").mockImplementation(() => undefined)
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  tom = servers.createStudent("tom", IDENTITIES.email)
  newPhone()
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
})
afterEach(() => jest.useRealTimers())

function newPhone(): void {
  clearAppDatabase(database)
  resetLoginServer()
  eraseIdentity()
}

const settle = () => jest.advanceTimersByTimeAsync(10_000)

/** Shown as c, b, a. */
function insertOldTasks(): void {
  insertPersonalEvent(EVENT)
  for (const [index, uuid] of ["c", "b", "a"].entries())
    insertOldTask(uuid, EVENT, index + 1)
}

async function signOut({ account }: AppUnderTest) {
  await account.client.signOut("keep")
  await settle()
}

const yes = () => Promise.resolve(true)

const eventsHere = () =>
  db
    .select()
    .from(personalEvents)
    .all()
    .map(({ uid }) => uid)

it("says which copy a second joining would replace, and keeps it after [Cancel]", async () => {
  insertPersonalEvent("before")
  const app = await openApp()
  await app.signIn(lea)
  await settle()
  expect(app.joining.getState()).toMatchObject({
    step: "ask",
    sheet: { replaces: null },
  })
  app.joining.answer("doNotAdd")
  await settle()
  app.joining.leave()
  expect(eventsHere()).toEqual([])
  await signOut(app)

  insertPersonalEvent("after")
  await app.signIn(tom)
  await settle()
  const { setAside } = await syncStorage.read([])
  expect(setAside).not.toBeNull()
  expect(app.joining.getState()).toMatchObject({
    step: "ask",
    sheet: { replaces: setAside },
  })
  app.joining.leave()
  await settle()
  expect(eventsHere()).toEqual(["after"])

  expect(await putBackCopy(app.account.client, yes)).toBe(true)
  expect(eventsHere()).toEqual(["before"])
  app.stop()
})

it("brings the tasks back as the student left them", async () => {
  insertOldTasks()
  reorderTasks(EVENT, ["b", "a", "c"])
  const before = db.select().from(checklistItems).all()
  await applyToPhone(
    { do: "setAside", savedAt: "2026-12-24T08:00:00.000Z" },
    { do: "erase", parts: ["records"] },
  )
  const app = await openApp()
  await putBackCopy(app.account.client, yes)
  expect(db.select().from(checklistItems).all()).toEqual(before)
  app.stop()
})
