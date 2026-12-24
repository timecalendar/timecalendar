/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import { act, render } from "@testing-library/react-native"
import type { QueueRow, SyncState } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { AppState, type AppStateStatus } from "react-native"

import { setDataRemoval } from "@/config/data-removal"
import { writeSyncOperations } from "@/db"
import { AccountProvider } from "@/features/account/data"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { insertCalendars } from "@/test-support/task-database"

import { getJoinedClasses } from "./arrivals"
import { checkAccount } from "./pull"
import { SyncRuntime } from "./runtime"

const mockSync = jest.fn((_options?: object) =>
  Promise.resolve({ status: "ok" as const }),
)
jest.mock("expo-sqlite", () => ({
  ...jest.requireActual<object>("@/test-support/node-expo-sqlite"),
}))
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("@/features/calendar/data", () => ({
  useSyncCalendars: () => ({ sync: mockSync }),
}))

const appStateListeners = new Set<(state: AppStateStatus) => void>()
const goTo = (...states: AppStateStatus[]) =>
  act(() => {
    for (const state of states)
      for (const listener of appStateListeners) listener(state)
  })
const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms))
/** Longer than the two seconds after an answer. */
const settle = () => pass(3000)

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.useFakeTimers()
  mockSync.mockClear()
  appStateListeners.clear()
  AppState.currentState = "active"
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    const listen = listener as (state: AppStateStatus) => void
    appStateListeners.add(listen)
    return { remove: () => appStateListeners.delete(listen) } as never
  })
  onlineManager.setOnline(true)
})
afterEach(() => {
  setDataRemoval("none")
  jest.restoreAllMocks()
  jest.useRealTimers()
})

async function open(state: SyncState) {
  const client = createStandInClient({ state })
  const view = await render(
    <AccountProvider value={{ client, identity: null, signIn: jest.fn() }}>
      <SyncRuntime />
    </AccountProvider>,
  )
  const count = () => client.calls.filter(([name]) => name === "syncNow").length
  /** What one moment asks, once everything before it is over. */
  const countOf = async (moment: () => unknown) => {
    await settle()
    const before = count()
    await moment()
    await settle()
    return count() - before
  }
  return { client, view, count, countOf }
}

const row = (change: Partial<QueueRow> = {}): QueueRow => ({
  id: "change-1",
  action: "set",
  kind: "subject",
  record: "algo",
  fields: ["note"],
  at: "2026-12-24T09:00:00.000Z",
  seen: 1,
  replaces: [],
  accepted: null,
  refused: [],
  ...change,
})
const queue = (change?: Partial<QueueRow>) =>
  writeSyncOperations([{ do: "queue", row: row(change) }])

describe("with an account", () => {
  it("syncs at each moment, once", async () => {
    const { count, countOf } = await open(STATES.upToDate)
    await settle()
    expect(count()).toBe(1)

    expect(await countOf(() => goTo("background", "active"))).toBe(1)
    expect(await countOf(() => act(() => checkAccount()))).toBe(1)
    expect(
      await countOf(() =>
        act(() => {
          onlineManager.setOnline(false)
          onlineManager.setOnline(true)
        }),
      ),
    ).toBe(1)
    expect(await countOf(() => act(() => queue()))).toBe(1)
    // The stand-in sends nothing, so the edit still waits.
    expect(await countOf(() => goTo("background"))).toBe(1)
  })

  it("does not take the control centre of iOS for a return", async () => {
    const { countOf } = await open(STATES.upToDate)
    expect(await countOf(() => goTo("inactive", "active"))).toBe(0)
  })

  it("does not answer to what the engine writes in the queue", async () => {
    const { countOf } = await open(STATES.upToDate)
    expect(await countOf(() => act(() => queue({ accepted: 9 })))).toBe(0)
    const refused = [{ reason: "tooLong", field: "note" }] as never
    expect(await countOf(() => act(() => queue({ refused })))).toBe(0)
  })

  it("waits for the first opening when iOS starts the app behind", async () => {
    AppState.currentState = "background"
    const { count } = await open(STATES.upToDate)
    await settle()
    expect(count()).toBe(0)
    await goTo("active")
    await settle()
    expect(count()).toBe(1)
  })

  it("starts nothing while this phone erases its data", async () => {
    setDataRemoval("running")
    const { count } = await open(STATES.upToDate)
    await goTo("background", "active")
    await settle()
    expect(count()).toBe(0)
  })

  it("leaves nothing behind", async () => {
    const { view, count } = await open(STATES.upToDate)
    await settle()
    await act(() => view.unmount())
    expect(appStateListeners.size).toBe(0)
    checkAccount()
    queue()
    await settle()
    expect(count()).toBe(1)
    expect(jest.getTimerCount()).toBe(0)
  })
})

describe("the classes of the calendars that arrive", () => {
  it("asks the school once, also when the joining sheet is closed", async () => {
    const { client, count } = await open(STATES.joining)
    await settle()
    expect(count()).toBe(0)
    insertCalendars("cal-1", "cal-2", "cal-3")
    await act(() => client.show({ state: STATES.upToDate }))
    await settle()
    expect(mockSync).toHaveBeenCalledTimes(1)
    expect(mockSync).toHaveBeenCalledWith({ freshAfterCurrent: true })
    await expect(getJoinedClasses()).resolves.toEqual({ status: "ok" })
    // The student has just joined.
    expect(count()).toBe(1)
  })

  it("asks once for the calendars that a sync brings, then not again", async () => {
    const { client, countOf } = await open(STATES.upToDate)
    await settle()
    const { syncNow } = client
    client.syncNow = async () => {
      insertCalendars("cal-1", "cal-2")
      return syncNow()
    }
    await countOf(() => act(() => checkAccount()))
    expect(mockSync).toHaveBeenCalledTimes(1)
    client.syncNow = syncNow
    await countOf(() => act(() => checkAccount()))
    expect(mockSync).toHaveBeenCalledTimes(1)
  })
})

describe("signed out", () => {
  it("does nothing: no timer, no listener, no read, no request", async () => {
    const listen = jest.spyOn(
      jest.requireMock<typeof import("@/test-support/node-expo-sqlite")>(
        "expo-sqlite",
      ),
      "addDatabaseChangeListener",
    )
    const online = jest.spyOn(onlineManager, "subscribe")
    const statements = jest.fn()
    database.onExecute = statements
    const { client, count, view } = await open(STATES.signedOut)
    await goTo("background", "active")
    checkAccount()
    await settle()
    expect(statements).not.toHaveBeenCalled()
    queue()
    await settle()
    expect(jest.getTimerCount()).toBe(0)
    expect(appStateListeners.size).toBe(0)
    expect(listen).not.toHaveBeenCalled()
    expect(online).not.toHaveBeenCalled()
    expect(count()).toBe(0)
    expect(view.toJSON()).toBeNull()

    // Until the student signs in.
    await act(() => client.show({ state: STATES.upToDate }))
    expect(listen).toHaveBeenCalled()
    expect(online).toHaveBeenCalled()
    await settle()
    expect(count()).toBe(1)
  })

  it("stops when the student leaves the account", async () => {
    const { client, countOf } = await open(STATES.upToDate)
    await settle()
    await act(() => client.show({ state: STATES.signedOut }))
    expect(await countOf(() => goTo("background", "active"))).toBe(0)
    expect(appStateListeners.size).toBe(0)
    expect(jest.getTimerCount()).toBe(0)
  })
})
