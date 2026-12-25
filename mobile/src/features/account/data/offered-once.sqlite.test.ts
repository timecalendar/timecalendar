/** @jest-environment ./jest/node-environment.js */
import type {
  Download,
  OfferedText,
  SyncMemory,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import { OFFERS } from "@timecalendar/client-core/sync/testing"

import { writeSyncOperations } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { readDevice } from "@/test-support/sync-device"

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

const [{ name: _, ...EVENT }] = OFFERS as [(typeof OFFERS)[number]]
const write = (...operations: SyncOperation[]) =>
  writeSyncOperations(operations)
/** The lines Home would show after the app starts again: nothing is in memory. */
const readLines = (): readonly OfferedText[] =>
  readDevice().offers.filter(({ closed }) => !closed)

describe("the line about a deleted text", () => {
  it("stays closed in the storage, so also after a kill", async () => {
    await write({ do: "offer", offer: EVENT })
    expect(readLines()).toEqual([EVENT])

    await write({ do: "offer", offer: { ...EVENT, closed: true } })
    expect(readLines()).toEqual([])
    // The account screen still has the text, with its tasks.
    expect(readDevice().offers).toEqual([{ ...EVENT, closed: true }])
  })

  it("stays closed after a full download", async () => {
    await write({ do: "offer", offer: { ...EVENT, closed: true } })
    const download: Download = {
      account: "account-1",
      epoch: "epoch-1",
      position: 4,
      restores: [],
      count: 0,
    }
    await write({ do: "hold", download, records: [] })
    await write({ do: "erase", parts: ["download"] })
    expect(readLines()).toEqual([])
    expect(readDevice().offers).toHaveLength(1)
  })
})

describe("the line about an account deleted from another device", () => {
  it("is still there after a kill, and closed for good", async () => {
    const memory: SyncMemory = {
      status: "deleted",
      account: "account-1",
      person: "person-1",
      server: "https://api.example.test",
      epoch: "epoch-1",
      position: 3,
      restores: [],
      format: 1,
      lastSyncAt: null,
      stopped: null,
      lastError: null,
      countDifference: null,
    }
    await write({ do: "remember", memory })
    expect(readDevice().memory?.status).toBe("deleted")

    // What the contract asks of `closeAccountDeleted`.
    await write({ do: "erase", parts: ["memory"] })
    expect(readDevice().memory).toBeNull()
  })
})
