/** @jest-environment ./jest/node-environment.js */
import {
  type AnyChange,
  type AnyRecord,
  type Fields,
  SYNC_FORMAT,
  type SyncRequest,
} from "@timecalendar/client-core/sync"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { syncStorage, writeStudentEdits } from "@/db"
import { runMigrations } from "@/db/migrate"
import {
  type AppUnderTest,
  openApp,
  readDisk,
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
import { withoutKnowing } from "@/test-support/older-version"

import { eraseIdentity } from "./session/identity"

// An event that repeats, written on another device. The phone keeps the rule, the name of
// a date and the marks in their place, and gives them back when the server loses them. The
// version before had no place for them: the update moves what it kept aside.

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

const SERIES = "7a1f2c3d-0000-4000-8000-000000000001"
const DAY = "2027-01-18"
const DATE = { event: SERIES, day: DAY }
const CHANGED = getDerivedId("changedDate", SERIES, DAY)
const MARK = getDerivedId("dateMark", SERIES, DAY)

const on = (day: string) => ({
  startsAt: `${day}T08:00:00Z`,
  endsAt: `${day}T10:00:00Z`,
})
const RULE = {
  from: "2027-01-11",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const series: Fields = {
  title: "Basket",
  color: "#112233",
  time: on("2027-01-11"),
  repeat: RULE,
}
const changed: Fields = {
  title: "Match",
  color: "#112233",
  time: on(DAY),
  partOf: DATE,
}
const mark: Fields = { date: DATE, hidden: true }

/** All that the account has, by record. */
const ALL = { [SERIES]: series, [CHANGED]: changed, [MARK]: mark }

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student
let app: AppUnderTest

const settle = () => jest.advanceTimersByTimeAsync(10_000)
async function sync() {
  const ran = app.account.client.syncNow()
  await settle()
  await ran
}

const byRecord = (records: readonly Pick<AnyRecord, "record" | "fields">[]) =>
  Object.fromEntries(records.map(({ record, fields }) => [record, fields]))
const inAccount = () => byRecord(servers.model.read(lea.identity.person))
const onPhone = async () => byRecord((await syncStorage.read("all")).records)

/** What this phone sent, in all or since a number of requests. */
const sent = (since = 0) =>
  servers.requests
    .slice(since)
    .filter(({ route }) => route === "POST /v1/sync")
    .map(({ body }) => body as SyncRequest<AnyChange>)
const changesSince = (since: number) =>
  sent(since).flatMap(({ changes }) => changes)

/** Another device of Léa, with a version that shows events that repeat. */
async function writeElsewhere(records: Readonly<Record<string, Fields>>) {
  const { memory } = await syncStorage.read([])
  const at = new Date().toISOString()
  const answer = servers.model.sync(lea.identity.person, {
    account: memory!.account,
    epoch: memory!.epoch,
    position: memory!.position,
    sentAt: at,
    format: SYNC_FORMAT,
    changes: Object.entries(records).map(([record, set]) => ({
      id: globalThis.crypto.randomUUID(),
      kind: record === MARK ? "dateMark" : "personalEvent",
      record,
      at,
      seen: memory!.position,
      set,
    })),
  })
  expect(answer).toMatchObject({
    answer: { results: Object.keys(records).map(() => ({ status: "ok" })) },
  })
}

beforeAll(async () => {
  database = await migrateAppDatabase()
})

/** The phone joined an account, then another device wrote the series. */
async function openPhoneWithSeries(records: Readonly<Record<string, Fields>>) {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  clearAppDatabase(database)
  resetLoginServer()
  eraseIdentity()
  servers = createAccountServers({ pageSize: 50 })
  lea = servers.createStudent("lea", IDENTITIES.google)
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
  app = await openApp()
  await app.signIn(lea)
  await settle()
  expect(app.joining.getState().step).toBe("ask")
  app.joining.answer("add")
  await settle()
  expect(app.joining.getState().step).toBe("done")
  app.joining.leave()
  await sync()
  servers.model.backUp()
  await writeElsewhere(records)
  await sync()
}

const keptAside = () => readDisk(database).tables.sync_unknown

beforeEach(() => openPhoneWithSeries(ALL))
afterEach(() => {
  app.stop()
  jest.useRealTimers()
})

it("has a place for the rule, the changed date and the mark", async () => {
  expect(await onPhone()).toEqual(ALL)
  expect([...new Set(sent().map(({ format }) => format))]).toEqual([
    SYNC_FORMAT,
  ])
  expect(keptAside()).toEqual([])
  expect(readDisk(database).tables.date_marks).toEqual([
    { id: MARK, ...DATE, hidden: 1, field_states: null },
  ])
})

it("finds no difference when it downloads the account again, and says nothing", async () => {
  servers.model.backUp()
  servers.model.restore(0)
  const since = servers.requests.length
  await sync()
  // It did read everything again, and not only the news.
  expect(sent(since).some(({ position }) => position === 0)).toBe(true)
  expect(changesSince(since)).toEqual([])
  expect((await syncStorage.read([])).queue).toEqual([])
  expect(await onPhone()).toEqual(ALL)
})

it("changes a title without a word about the rule", async () => {
  const since = servers.requests.length
  writeStudentEdits([
    {
      do: "change",
      kind: "personalEvent",
      record: SERIES,
      fields: { title: "Handball" },
    },
  ])
  await sync()
  expect(changesSince(since).map(({ set }) => set)).toEqual([
    { title: "Handball" },
  ])
  const all = { ...ALL, [SERIES]: { ...series, title: "Handball" } }
  expect(inAccount()).toEqual(all)
  expect(await onPhone()).toEqual(all)
})

it("brings a deleted series back with its rule, under a new id", async () => {
  const { undo } = writeStudentEdits([
    { do: "delete", kind: "personalEvent", record: SERIES },
  ])
  await sync()
  expect(inAccount()).toEqual({ [CHANGED]: changed, [MARK]: mark })
  writeStudentEdits(undo)
  await sync()
  const { [CHANGED]: _, [MARK]: __, ...others } = inAccount()
  expect(Object.values(others)).toEqual([series])
  expect(Object.keys(others)).not.toEqual([SERIES])
  expect(await onPhone()).toEqual(inAccount())
})

it("gives the whole series and its marks back to a server that lost them", async () => {
  // The backup is from before the series.
  servers.model.restore(0)
  expect(inAccount()).toEqual({})
  const since = servers.requests.length
  await sync()
  expect(inAccount()).toEqual(ALL)
  // As repairs: they never replace what another device typed meanwhile.
  expect(changesSince(since).every(({ at }) => at === null)).toBe(true)
  expect(await onPhone()).toEqual(ALL)
})

describe("the update from the version before", () => {
  /** What that version leaves on the phone: it says format 1, and shows no series. */
  async function openOlderPhone() {
    app.stop()
    await withoutKnowing("dateMark", null, () =>
      withoutKnowing("personalEvent", "repeat", () =>
        withoutKnowing("personalEvent", "partOf", () =>
          openPhoneWithSeries(ALL),
        ),
      ),
    )
    const { memory } = await syncStorage.read([])
    database.sqlite
      .prepare("UPDATE sync_state SET memory = ?")
      .run(JSON.stringify({ ...memory, format: 1 }))
    app.stop()
    expect(keptAside()).toHaveLength(3)
  }

  /** The app opens again, updated. `isOnline` says whether an answer can come. */
  async function openUpdated({ isOnline }: { isOnline: boolean }) {
    if (!isOnline)
      jest
        .spyOn(globalThis, "fetch")
        .mockRejectedValue(new TypeError("Network request failed"))
    await runMigrations()
    app = await openApp()
    await settle()
  }
  const goOnline = () =>
    jest
      .spyOn(globalThis, "fetch")
      .mockImplementation((input, init) =>
        Promise.resolve(servers.serve(String(input), init)),
      )

  it("shows the series at the first start, without a network", async () => {
    await openOlderPhone()
    await openUpdated({ isOnline: false })
    expect(keptAside()).toEqual([])
    expect(await onPhone()).toEqual(ALL)
    expect(readDisk(database).tables.date_marks).toHaveLength(1)
    goOnline()
  })

  it("then downloads the account once, and a later rule stays", async () => {
    await openOlderPhone()
    await openUpdated({ isOnline: false })
    // Typed while there is no network, and not lost by the download.
    writeStudentEdits([
      {
        do: "change",
        kind: "personalEvent",
        record: SERIES,
        fields: { title: "Handball" },
      },
    ])
    goOnline()
    const since = servers.requests.length
    await sync()
    await sync()
    const starts = sent(since).filter(({ position }) => position === 0)
    expect(starts).toHaveLength(1)
    expect(changesSince(since).map(({ set }) => set)).toEqual([
      { title: "Handball" },
    ])
    const repeat = { ...RULE, until: "2027-03-01" }
    await writeElsewhere({ [SERIES]: { repeat } })
    await sync()
    await sync()
    const all = { ...ALL, [SERIES]: { ...series, title: "Handball", repeat } }
    expect(await onPhone()).toEqual(all)
    expect(inAccount()).toEqual(all)
    expect(keptAside()).toEqual([])
  })
})
