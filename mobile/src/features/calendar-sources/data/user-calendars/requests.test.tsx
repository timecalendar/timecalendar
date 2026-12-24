/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"
import { STATES } from "@timecalendar/client-core/sync/testing"
import type { PropsWithChildren } from "react"

import { customFetch } from "@/api/mutator"
import { db, userCalendars } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { inAccount } from "@/test-support/in-account"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { createTestQueryClient } from "@/test-support/query-client"
import { insertCalendars } from "@/test-support/task-database"

import { useUserCalendarActions } from "./actions"
import {
  drainPendingServerCalendarDeletes,
  getPendingServerCalendarDeletes,
} from "./pending-deletes"
import { useRenameCalendar } from "./rename"
import { findAll } from "./repository"

// What leaves the phone when a calendar is removed or renamed, without an account and
// with one, on a real database. Only the request itself is replaced.

jest.mock("@/api/mutator")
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

const mockFetch = customFetch as jest.Mock
const queries = createTestQueryClient()

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  insertCalendars("cal-1", "cal-2")
  mockFetch.mockReset().mockResolvedValue({ name: "As the server says" })
})

afterEach(() => queries.clear())

const requests = () =>
  mockFetch.mock.calls.map(
    ([path, { method }]) => `${String(method)} ${String(path)}`,
  )

const names = async () => (await findAll()).map(({ name }) => name)
const sharedNames = () =>
  db
    .select()
    .from(userCalendars)
    .all()
    .map(({ serverName }) => serverName)

/** Without a state: as every screen when nothing gives an account. */
async function openCalendars(state?: (typeof STATES)[keyof typeof STATES]) {
  const { result } = await renderHook(
    () => ({
      ...useUserCalendarActions(),
      ...useRenameCalendar(),
    }),
    {
      wrapper: ({ children }: PropsWithChildren) => {
        const screen = <queries.wrapper>{children}</queries.wrapper>
        return state ? inAccount(screen, { state }) : screen
      },
    },
  )
  return {
    remove: () =>
      act(async () => {
        await result.current.remove("cal-1")
        await drainPendingServerCalendarDeletes()
      }),
    rename: () =>
      act(() =>
        result.current.rename({
          id: "cal-1",
          token: "token-cal-1",
          name: "  Mine  ",
        }),
      ),
  }
}

// As before the account existed, for each way of not having one.
describe.each([
  ["no account is given to the app", undefined],
  ["signed out", STATES.signedOut],
  ["the account was deleted", STATES.accountDeleted],
  ["the question of joining is still open", STATES.joining],
] as const)("without an account: %s", (_, state) => {
  it("removing a calendar tells the server", async () => {
    const calendars = await openCalendars(state)
    await calendars.remove()
    expect(await names()).toEqual(["cal-2"])
    expect(requests()).toEqual(["POST /v1/calendars/delete"])
  })

  it("renaming a calendar changes the shared name", async () => {
    const calendars = await openCalendars(state)
    await calendars.rename()
    expect(requests()).toEqual(["PATCH /v1/calendars/token-cal-1"])
    expect(await names()).toEqual(["As the server says", "cal-2"])
    expect(sharedNames()[0]).toBe("As the server says")
  })
})

describe.each(["upToDate", "offline", "sessionEnded"] as const)(
  "in an account, %s",
  (status) => {
    it("removing a calendar sends nothing, now or later", async () => {
      const calendars = await openCalendars(STATES[status])
      await calendars.remove()
      expect(await names()).toEqual(["cal-2"])
      expect(getPendingServerCalendarDeletes()).toEqual([])
      expect(requests()).toEqual([])
    })

    it("renaming a calendar sends nothing, and keeps the shared name", async () => {
      const before = sharedNames()
      const calendars = await openCalendars(STATES[status])
      await calendars.rename()
      expect(await names()).toEqual(["Mine", "cal-2"])
      expect(sharedNames()).toEqual(before)
      expect(requests()).toEqual([])
    })
  },
)
