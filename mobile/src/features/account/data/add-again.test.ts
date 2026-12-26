/** @jest-environment ./jest/node-environment.js */
import type { CalendarOnServer } from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { calendarEvents, db, syncStorage, userCalendars } from "@/db"
import { saveRefreshProblems } from "@/features/calendar-sources/data/user-calendars/refresh-problems"
import {
  addAgain,
  isAvailableAgain,
  nameToShare,
  setOwnName,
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
const NEWER = makeCalendar(
  "10000000-0000-4000-8000-000000000003",
  "token-newer",
)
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

/** A refresh of the classes: the server has the calendars of these tokens or not. */
async function refresh(): Promise<void> {
  const tokens = readCalendars().flatMap(({ token }) => token || [])
  const has = ({ token, id }: CalendarOnServer) =>
    tokens.includes(token) && servers.model.hasCalendar(id)
  const found = new Set([OLD, NEW, NEWER].filter(has).map((one) => one.token))
  const missing = new Set(tokens.filter((token) => !found.has(token)))
  await commitSync([], { received: new Set(), found, missing })
}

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

// The student added the lost calendar again, and typed. Then the server is restored,
// before the new link was accepted.
describe("a restore takes the new calendar away before the account heard of it", () => {
  const readInAccount = () => servers.model.read(lea.identity.person)
  const readClasses = () =>
    db
      .select()
      .from(calendarEvents)
      .all()
      .map(({ uid, userCalendarId }) => [uid, userCalendarId])
  const CLASS = {
    uid: "class-1",
    title: "Algo",
    color: "#112233",
    groupColor: "#112233",
    startsAt: AT,
    endsAt: "2026-06-14T11:00:00.000Z",
    exportedAt: AT,
    allDay: false,
    teachers: "[]",
    tags: "[]",
    type: "cm",
    userCalendarId: OLD.id,
  }

  /** The phone is open, and the server has the backup of before the new calendar. */
  async function addThenRestore() {
    const { onA, onB, subscriptionId } = await joinTwoPhones()
    servers.model.loseCalendars("address")
    const app = await openPhone(onA)
    await commitSync([CLASS])
    await refresh()
    servers.model.backUp()
    servers.model.addCalendar("address", NEW)
    expect(await addAgain(subscriptionId, toRow(NEW))).toBe("added")
    await setOwnName(NEW.id, "Ma licence")
    // For the second restore: the server had the new calendar by then.
    servers.model.backUp()
    servers.model.restore(1)
    expect(servers.model.hasCalendar(NEW.id)).toBe(false)
    return { app, onB, subscriptionId }
  }

  it.each([
    ["and a refresh said so first", true],
    ["and no refresh ran", false],
  ])(
    "one restore, %s: the edits arrive, and the link is forgotten",
    async (_, isRefreshed) => {
      const { app, subscriptionId } = await addThenRestore()
      if (isRefreshed) await refresh()
      await sync(app)
      expect(readInAccount()).toMatchObject([
        {
          record: subscriptionId,
          fields: { name: "Ma licence" },
          calendar: null,
        },
      ])
      const forgotten = {
        id: NEW.id,
        subscriptionId,
        token: "",
        name: "Ma licence",
        serverName: "Licence",
        unavailableSince: expect.any(String),
      }
      expect(readCalendars()).toMatchObject([forgotten])
      expect((await syncStorage.read([])).queue).toEqual([])
      expect(readClasses()).toEqual([[CLASS.uid, NEW.id]])

      // The server has it again. The account does not: the phone must not say it works.
      servers.model.addCalendar("address", NEW)
      await refresh()
      expect(readCalendars()).toMatchObject([forgotten])
      await sync(app)
      expect(readCalendars()).toMatchObject([forgotten])
      app.stop()
    },
  )

  it("two restores, and the second one brings it back: the link arrives", async () => {
    const { app, onB, subscriptionId } = await addThenRestore()
    await refresh()
    expect(readCalendars()).toMatchObject([
      { token: NEW.token, unavailableSince: expect.any(String) },
    ])
    servers.model.restore(0)
    await sync(app)
    expect(readInAccount()).toMatchObject([
      { record: subscriptionId, fields: { name: "Ma licence" }, calendar: NEW },
    ])
    await refresh()
    const expected = [
      {
        id: NEW.id,
        token: NEW.token,
        subscriptionId,
        name: "Ma licence",
        unavailableSince: null,
      },
    ]
    expect(readCalendars()).toMatchObject(expected)
    expect((await syncStorage.read([])).queue).toEqual([])
    expect(readClasses()).toEqual([[CLASS.uid, NEW.id]])
    app.stop()

    const other = await openPhone(onB)
    await sync(other)
    expect(readCalendars()).toMatchObject(expected)
    other.stop()
  })

  it("a new import repairs it on both phones", async () => {
    const { app, onB, subscriptionId } = await addThenRestore()
    await sync(app)
    servers.model.addCalendar("address", NEWER)
    expect(await isAvailableAgain(subscriptionId)).toBe(false)
    expect(await nameToShare(subscriptionId)).toBe("Licence")
    expect(await addAgain(subscriptionId, toRow(NEWER))).toBe("added")
    await sync(app)
    const expected = [
      {
        id: NEWER.id,
        token: NEWER.token,
        subscriptionId,
        name: "Ma licence",
        unavailableSince: null,
      },
    ]
    expect(readInAccount()).toMatchObject([
      { record: subscriptionId, calendar: NEWER },
    ])
    expect(readCalendars()).toMatchObject(expected)
    expect((await syncStorage.read([])).queue).toEqual([])
    expect(readClasses()).toEqual([[CLASS.uid, NEWER.id]])
    app.stop()

    const other = await openPhone(onB)
    await sync(other)
    expect(readCalendars()).toMatchObject(expected)
    other.stop()
  })
})

it("gives the link of a calendar marked as missing when the student signs in", async () => {
  const app = await openPhone(null)
  await upsert(toRow(OLD))
  servers.model.backUp()
  servers.model.loseCalendars("address")
  await refresh()
  expect(readCalendars()).toMatchObject([
    { unavailableSince: expect.any(String) },
  ])
  // The server has it again, and no refresh has said so yet.
  servers.model.restore(0)
  await joinNow(app)
  const [{ subscriptionId } = {}] = readCalendars()
  expect(servers.model.read(lea.identity.person)).toMatchObject([
    { record: subscriptionId, calendar: OLD },
  ])
  expect((await syncStorage.read([])).queue).toEqual([])
  await refresh()
  expect(readCalendars()).toMatchObject([
    { token: OLD.token, unavailableSince: null },
  ])
  app.stop()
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
