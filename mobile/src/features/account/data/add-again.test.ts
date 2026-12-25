/** @jest-environment ./jest/node-environment.js */
import type { CalendarOnServer } from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { db, syncStorage, userCalendars } from "@/db"
import { saveRefreshProblems } from "@/features/calendar-sources/data/user-calendars/refresh-problems"
import {
  addAgain,
  isAvailableAgain,
  updateName,
  upsert,
} from "@/features/calendar-sources/data/user-calendars/repository"
import { commitSync } from "@/features/calendar/data/sync/repository"
import {
  type AppUnderTest,
  type Disk,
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
import { resetLoginServer } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { eraseIdentity } from "./session/identity"

// The server no longer has a calendar of an account, or its school refuses its link. The
// student imports a link again on one phone: it stays one calendar everywhere.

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

const AT = "2026-06-14T09:00:00.000Z"
const makeCalendar = (id: string, token: string): CalendarOnServer => ({
  id,
  token,
  name: "Licence",
  schoolName: "School",
  schoolId: null,
  lastUpdatedAt: AT,
  createdAt: AT,
})
const OLD = makeCalendar("10000000-0000-4000-8000-000000000001", "token-old")
const NEW = makeCalendar("10000000-0000-4000-8000-000000000002", "token-new")
const toRow = ({ id, token, name }: CalendarOnServer) => ({
  id,
  token,
  name,
  schoolName: "School",
  schoolId: undefined,
  visible: true,
  createdAt: new Date(AT),
  lastUpdatedAt: new Date(AT),
})

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student

const settle = () => jest.advanceTimersByTimeAsync(10_000)
const readCalendars = () => db.select().from(userCalendars).all()

async function openPhone(disk: Disk | null): Promise<AppUnderTest> {
  clearAppDatabase(database)
  resetLoginServer()
  eraseIdentity()
  if (disk) writeDisk(database, disk)
  const app = await openApp()
  await settle()
  return app
}

async function joinNow(app: AppUnderTest): Promise<void> {
  await app.signIn(lea)
  await settle()
  if (app.joining.getState().step === "ask") app.joining.answer("add")
  await settle()
  expect(app.joining.getState().step).toBe("done")
  app.joining.leave()
}

async function sync({ account }: AppUnderTest): Promise<void> {
  const ran = account.client.syncNow()
  await settle()
  await ran
  expect(account.client.getState().status).toBe("upToDate")
}

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  // The app logs each request in development.
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  servers.model.addCalendar("address", OLD)
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
})
afterEach(() => jest.useRealTimers())

/** Two phones of the account, with the old calendar. */
async function joinTwoPhones() {
  const a = await openPhone(null)
  await upsert(toRow(OLD))
  await joinNow(a)
  const [{ subscriptionId } = {}] = readCalendars()
  a.stop()
  const onA = readDisk(database)
  const b = await openPhone(null)
  await joinNow(b)
  expect(readCalendars()).toMatchObject([{ id: OLD.id, subscriptionId }])
  b.stop()
  return { onA, onB: readDisk(database), subscriptionId: subscriptionId! }
}

it("adds a calendar again under its subscription, with the name that waited, on both phones", async () => {
  const { onA, onB, subscriptionId } = await joinTwoPhones()
  servers.model.loseCalendars("address")
  servers.model.addCalendar("address", NEW)
  const again = await openPhone(onA)
  await commitSync([], {
    received: new Set(),
    found: new Set(),
    missing: new Set([OLD.token]),
  })
  expect(await isAvailableAgain(subscriptionId)).toBe(false)
  await updateName(OLD.id, "Ma licence")
  expect(await addAgain(subscriptionId, toRow(NEW))).toBe("added")
  await sync(again)

  // The alerts are asked for each id of this table.
  const expected = [
    {
      id: NEW.id,
      token: NEW.token,
      subscriptionId,
      name: "Ma licence",
      visible: true,
      unavailableSince: null,
    },
  ]
  expect(readCalendars()).toMatchObject(expected)
  expect((await syncStorage.read([])).queue).toEqual([])
  expect(servers.model.read(lea.identity.person)).toMatchObject([
    { record: subscriptionId, fields: { name: "Ma licence" }, calendar: NEW },
  ])
  again.stop()

  const other = await openPhone(onB)
  await sync(other)
  expect(readCalendars()).toMatchObject(expected)
  other.stop()
})

it("gives the new link of a calendar that stopped to both phones", async () => {
  const { onA, onB, subscriptionId } = await joinTwoPhones()
  servers.model.addCalendar("new address", NEW)
  const again = await openPhone(onA)
  saveRefreshProblems(
    new Map([
      [
        OLD.id,
        { state: "link_dead", since: AT, isEmpty: false, needsNewLink: true },
      ],
    ]),
  )
  servers.model.stopCalendars("address")
  expect(await addAgain(subscriptionId, toRow(NEW))).toBe("added")
  await sync(again)

  const expected = [
    { id: NEW.id, token: NEW.token, subscriptionId, name: "Licence" },
  ]
  expect(readCalendars()).toMatchObject(expected)
  expect((await syncStorage.read([])).queue).toEqual([])
  again.stop()

  const other = await openPhone(onB)
  await sync(other)
  expect(readCalendars()).toMatchObject(expected)
  other.stop()
})
