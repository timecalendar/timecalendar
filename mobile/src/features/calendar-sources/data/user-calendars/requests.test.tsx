/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"
import { STATES } from "@timecalendar/client-core/sync/testing"
import type { PropsWithChildren } from "react"

import { customFetch } from "@/api/mutator"
import { db, eq, sql, syncState, userCalendars } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { inAccount } from "@/test-support/in-account"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { createTestQueryClient } from "@/test-support/query-client"
import { applyToPhone, readQueue, signIn } from "@/test-support/sync-memory"
import { insertCalendars } from "@/test-support/task-database"

import { useUserCalendarActions } from "./actions"
import { useAddCalendar } from "./add-calendar"
import {
  drainPendingServerCalendarDeletes,
  getPendingServerCalendarDeletes,
} from "./pending-deletes"
import { useRenameCalendar } from "./rename"
import {
  findAll,
  saveSubscriptionsAtStart,
  updateNames,
  upsert,
} from "./repository"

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
  db.update(userCalendars)
    .set({ serverName: sql`'Shared ' || ${userCalendars.name}` })
    .run()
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

const heldNames = async () =>
  (await findAll()).map(({ id, name }) => [id, name])

/** The server lacks "cal-1", and the student adds it again. It answers `name`. */
async function addMissingAgain(name: string) {
  db.update(userCalendars)
    .set({ unavailableSince: "2026-12-24T09:00:00.000Z" })
    .where(eq(userCalendars.id, "cal-1"))
    .run()
  const missing = (await findAll()).find(({ id }) => id === "cal-1")
  mockFetch
    .mockResolvedValueOnce({ token: "token-new" })
    .mockResolvedValueOnce({
      id: "cal-new",
      token: "token-new",
      name,
      schoolName: "School",
      lastUpdatedAt: "2026-12-24T09:00:00.000Z",
      createdAt: "2026-12-24T09:00:00.000Z",
    })
  const { result } = await renderHook(
    () => useAddCalendar(missing!.subscriptionId),
    { wrapper: queries.wrapper },
  )
  await act(() =>
    result.current.addCalendarFromUrl("https://example.com/cal.ics", {
      name: "Typed in the import",
      schoolId: "school-1",
    }),
  )
  expect(requests()).toEqual([
    "POST /calendars",
    "GET /calendars/by-token/token-new",
  ])
}

/** The name that everyone who has the calendar will read. */
const sentName = (): unknown => JSON.parse(mockFetch.mock.calls[0][1].body).name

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

// The data of this phone is that of an account, also after a sign-out that kept it.
describe.each([
  ["upToDate", { status: "on" }],
  ["offline", { status: "on" }],
  ["sessionEnded", { status: "on" }],
  ["signedOut", { status: "kept" }],
  ["accountDeleted", { status: "deleted" }],
] as const)("with the data of an account, %s", (status, memory) => {
  beforeEach(() => signIn(memory))

  it("removing a calendar sends nothing, now or later", async () => {
    const calendars = await openCalendars(STATES[status])
    await calendars.remove()
    expect(await names()).toEqual(["cal-2"])
    expect(getPendingServerCalendarDeletes()).toEqual([])
    expect(requests()).toEqual([])
  })

  it("renaming a calendar sends nothing, and keeps the shared name", async () => {
    const calendars = await openCalendars(STATES[status])
    await calendars.rename()
    expect(await names()).toEqual(["Mine", "cal-2"])
    expect(sharedNames()).toEqual(["Shared cal-1", "Shared cal-2"])
    expect(requests()).toEqual([])
  })
})

it("removing a calendar whose link the phone forgot sends nothing, now or later", async () => {
  saveSubscriptionsAtStart()
  await signIn()
  const [{ subscriptionId } = {}] = await findAll()
  await applyToPhone({
    do: "put",
    kind: "calendar",
    record: subscriptionId!,
    fields: {},
    calendar: null,
  })
  await applyToPhone({ do: "erase", parts: ["memory"] })
  const calendars = await openCalendars(STATES.signedOut)
  await calendars.remove()
  expect(await names()).toEqual(["cal-2"])
  expect(getPendingServerCalendarDeletes()).toEqual([])
  expect(requests()).toEqual([])
})

it("asks whose name it is at the rename, not when the page opens", async () => {
  const calendars = await openCalendars(STATES.signedOut)
  await signIn({ status: "kept" })
  await calendars.rename()
  expect(await names()).toEqual(["Mine", "cal-2"])
  expect(requests()).toEqual([])
})

it.each([
  ["on", STATES.upToDate, [expect.stringMatching(/^delete calendar /)]],
  ["kept", STATES.signedOut, []],
] as const)(
  "a removal reaches the account only while signed in: %s",
  async (status, state, waiting) => {
    await signIn({ status })
    const calendars = await openCalendars(state)
    await calendars.remove()
    expect(await readQueue()).toEqual(waiting)
  },
)

describe.each([
  ["signed in", STATES.offline, "on"],
  ["signed out, with the data kept", STATES.signedOut, "kept"],
] as const)("the student's own name, %s", (_, state, status) => {
  beforeEach(async () => {
    await signIn({ status })
    const calendars = await openCalendars(state)
    await calendars.rename()
  })

  it("stays when a refresh brings the server's, and still waits to be sent", async () => {
    const waiting = await readQueue()
    expect(waiting).toEqual([expect.stringMatching(/^set calendar \S+ name$/)])
    await updateNames([{ id: "cal-1", name: "New shared name" }])
    expect(await names()).toEqual(["Mine", "cal-2"])
    expect(sharedNames()[0]).toBe("New shared name")
    expect(await readQueue()).toEqual(waiting)
  })

  it("is not in what is sent to add a missing calendar again", async () => {
    await addMissingAgain("Shared cal-1")
    expect(sentName()).toBe("Shared cal-1")
    expect(JSON.stringify(mockFetch.mock.calls)).not.toContain("Mine")
    expect(await heldNames()).toContainEqual(["cal-new", "Mine"])
  })
})

// Closing "This account was deleted" erases what the phone knew of the account.
describe("the student's own name, after the account was deleted and its message closed", () => {
  const closeAccount = async () => {
    await signIn({ status: "deleted" })
    await applyToPhone({ do: "erase", parts: ["memory"] })
    expect(db.select().from(syncState).all()).toEqual([])
  }

  it("stays at a refresh, and adding the calendar again sends the shared one", async () => {
    await signIn()
    await (await openCalendars(STATES.upToDate)).rename()
    await closeAccount()

    await updateNames([{ id: "cal-1", name: "New shared name" }])
    expect(await names()).toEqual(["Mine", "cal-2"])
    expect(sharedNames()[0]).toBe("New shared name")

    await addMissingAgain("New shared name")
    expect(sentName()).toBe("New shared name")
    expect(JSON.stringify(mockFetch.mock.calls)).not.toContain("Mine")
    await updateNames([{ id: "cal-new", name: "Newer shared name" }])
    expect(await heldNames()).toContainEqual(["cal-new", "Mine"])
  })

  it("stays when the student adds the link of a calendar that is still here", async () => {
    await signIn()
    await (await openCalendars(STATES.upToDate)).rename()
    await closeAccount()
    const [mine] = await findAll()
    await upsert({ ...mine!, name: "New shared name" })
    expect(await names()).toEqual(["Mine", "cal-2"])
    expect(sharedNames()[0]).toBe("New shared name")
  })

  it("stays for a calendar of an older version, renamed before any refresh", async () => {
    db.update(userCalendars).set({ serverName: null }).run()
    await signIn()
    await (await openCalendars(STATES.upToDate)).rename()
    await closeAccount()
    await updateNames([{ id: "cal-1", name: "New shared name" }])
    expect(await names()).toEqual(["Mine", "cal-2"])
    await addMissingAgain("New shared name")
    expect(sentName()).toBe("New shared name")
  })

  it("is not sent for a calendar that this phone never had from the server", async () => {
    db.update(userCalendars)
      .set({
        name: "Mine",
        token: "",
        serverName: null,
        subscriptionId: "subscription-1",
      })
      .where(eq(userCalendars.id, "cal-1"))
      .run()
    await closeAccount()
    await addMissingAgain("")
    expect(sentName()).toBe("")
    expect(await heldNames()).toContainEqual(["cal-new", "Mine"])
  })
})
