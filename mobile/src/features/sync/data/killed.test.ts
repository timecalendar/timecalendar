/** @jest-environment ./jest/node-environment.js */
import type {
  SyncAnswer,
  SyncRequest,
  SyncStorage,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"

import { db, personalEvents, writeSyncOperations } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { readDevice } from "@/test-support/sync-device"

import { createSyncRunner } from "./runner"

// The real engine, the real runner and a real database. The storage reads through the
// tests' own reader until the app has one.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const SERVER = "https://api.example.test"
const EPOCH = "20000000-0000-4000-8000-00000000000a"
const PAGE = 50
const TOTAL = 200

const storage: SyncStorage = {
  keeps: "device",
  read: () => Promise.resolve(readDevice()),
  readDownload: () => Promise.resolve([]),
  apply: (operations) => {
    writeSyncOperations(operations)
    return Promise.resolve("applied" as const)
  },
}

function answerAfter(position: number): SyncAnswer {
  const next = Math.min(position + PAGE, TOTAL)
  const isLast = next === TOTAL
  return {
    epoch: EPOCH,
    restart: false,
    restores: null,
    results: [],
    position: next,
    ...(isLast ? { more: false, count: TOTAL } : { more: true, count: null }),
    records: Array.from({ length: next - position }, (_, index) => ({
      kind: "personalEvent",
      record: `event-${position + index}`,
      version: position + index + 1,
      fields: {
        title: "Oral",
        color: "#112233",
        time: {
          startsAt: "2027-01-11T08:00:00Z",
          endsAt: "2027-01-11T09:00:00Z",
        },
      },
    })),
  } as SyncAnswer
}

/** An app that starts, and is killed while it waits for the answer `killedAt`. */
async function startApp(killedAt = Infinity) {
  const asked: number[] = []
  const client = createSyncClient({
    storage,
    compare,
    server: SERVER,
    whenDeleted: "keepData",
    platform: {
      now: Date.now,
      newId: () => globalThis.crypto.randomUUID(),
      random: () => 0.5,
    },
    network: {
      sync: ({ position }: SyncRequest) => {
        asked.push(position)
        return asked.length >= killedAt
          ? new Promise(() => undefined)
          : Promise.resolve({ status: "ok", answer: answerAfter(position) })
      },
      readAccount: () => Promise.resolve({ status: "none", isOffline: true }),
      startAccount: () => Promise.resolve({ status: "none", isOffline: true }),
      matchCalendars: () =>
        Promise.resolve({ status: "ok", answer: { matches: [] } }),
    },
  })
  await client.start()
  createSyncRunner({ client, hasUnsent: () => false }).check()
  await new Promise((resolve) => setTimeout(resolve, 300))
  return { client, asked }
}

const countEvents = () => db.select().from(personalEvents).all().length

it("gets everything at the next start when the app was killed during a download", async () => {
  clearAppDatabase(await migrateAppDatabase())
  writeSyncOperations([
    {
      do: "remember",
      memory: {
        status: "on",
        account: "account-1",
        server: SERVER,
        epoch: EPOCH,
        position: 0,
        restores: [],
        format: 1,
        lastSyncAt: null,
        stopped: null,
        lastError: null,
        countDifference: null,
      },
    },
  ])

  expect((await startApp(3)).asked).toEqual([0, 50, 100])
  // All of it or none of it: the screens never show a part.
  expect(countEvents()).toBe(0)

  const { asked, client } = await startApp()
  expect(asked).toEqual([0, 50, 100, 150])
  expect(countEvents()).toBe(TOTAL)
  expect(client.getState()).toMatchObject({
    status: "upToDate",
    lastError: null,
  })
})
