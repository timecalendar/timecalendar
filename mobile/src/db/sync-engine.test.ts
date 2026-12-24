/** @jest-environment ./jest/node-environment.js */
import type {
  Change,
  LiveRecord,
  SyncAnswer,
  SyncNetwork,
  SyncRequest,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { readQueue, SIGNED_IN, signIn } from "@/test-support/sync-memory"

import {
  newId,
  type StudentEdit,
  syncStorage,
  writeDeviceData,
  writeStudentEdits,
} from "./index"

// The engine on the storage of this phone, with a server that has one account.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

const event = (record: string, title = "Dentiste") =>
  ({
    do: "create",
    kind: "personalEvent",
    record,
    fields: {
      title,
      color: "#112233",
      time: {
        startsAt: "2027-01-11T08:00:00Z",
        endsAt: "2027-01-11T10:00:00Z",
      },
    },
  }) satisfies StudentEdit

/** An account in memory, and what each request asked. */
function openAccount(content: readonly LiveRecord[]) {
  const requests: SyncRequest[] = []
  const records = new Map(content.map((item) => [item.record, item]))
  let position = SIGNED_IN.position

  const write = ({ id, kind, record, set }: Change) => {
    position += 1
    const fields = { ...records.get(record)?.fields, ...set }
    records.set(record, {
      kind,
      record,
      fields,
      version: position,
    } as LiveRecord)
    return { id, status: "ok" as const, version: position }
  }
  const sync = async (request: SyncRequest) => {
    requests.push(request)
    const results = request.changes.map(write)
    const answer: SyncAnswer = {
      epoch: SIGNED_IN.epoch,
      restart: false,
      restores: request.position === 0 ? [] : null,
      results,
      records: [...records.values()].filter(
        ({ version }) => version > request.position,
      ),
      position,
      more: false,
      count: records.size,
    }
    return { status: "ok", answer } as const
  }
  const offline = async () => ({ status: "none", isOffline: true }) as const
  const network: SyncNetwork = {
    sync,
    readAccount: offline,
    startAccount: offline,
    matchCalendars: async () => ({ status: "ok", answer: { matches: [] } }),
  }
  const open = async (server = SIGNED_IN.server) => {
    const client = createSyncClient({
      storage: syncStorage,
      network,
      platform: { now: Date.now, newId, random: () => 0.5 },
      server,
      whenDeleted: "keepData",
      compare,
    })
    await client.start()
    return client
  }
  const changes = () => requests.flatMap((request) => request.changes)
  return { open, requests, changes }
}

const inAccount = ({ kind, record, fields }: ReturnType<typeof event>) =>
  ({ kind, record, fields, version: 5 }) as LiveRecord

it("sends an edit with the value that the phone has now, then empties the queue", async () => {
  await signIn()
  writeStudentEdits([event("event-1")])
  writeStudentEdits([
    {
      do: "change",
      kind: "personalEvent",
      record: "event-1",
      fields: { exam: "forced" },
    },
  ])
  const account = openAccount([])
  await (await account.open()).syncNow()
  expect(account.changes()).toEqual([
    expect.objectContaining({
      record: "event-1",
      set: expect.objectContaining({ title: "Dentiste" }),
    }),
    expect.objectContaining({ record: "event-1", set: { exam: "yes" } }),
  ])
  expect(await readQueue()).toEqual([])
})

it("downloads everything when the tables were emptied by accident, and deletes nothing elsewhere", async () => {
  const events = ["event-1", "event-2", "event-3"].map((id) => event(id))
  writeDeviceData(events)
  await signIn()
  database.sqlite.exec("DELETE FROM personal_events")

  const account = openAccount(events.map(inAccount))
  await (await account.open()).syncNow()

  expect(account.requests.some(({ position }) => position === 0)).toBe(true)
  expect(account.changes()).toEqual([])
  const { records, queue } = await syncStorage.read("all")
  expect(records.map(({ record }) => record)).toEqual([
    "event-1",
    "event-2",
    "event-3",
  ])
  expect(queue).toEqual([])
})

it("sends nothing to another server than the one of the queue", async () => {
  await signIn()
  writeStudentEdits([event("event-1")])
  const account = openAccount([])
  await (await account.open("https://preview.example.org")).syncNow()
  expect(account.requests).toEqual([])
  expect(await readQueue()).toHaveLength(1)
})
