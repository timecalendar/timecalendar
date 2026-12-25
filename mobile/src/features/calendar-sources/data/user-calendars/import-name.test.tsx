/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"
import {
  PHONE_SYNC_FORMAT,
  type SyncAnswer,
  type SyncRequest,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { STATES } from "@timecalendar/client-core/sync/testing"

import type { CalendarForPublic } from "@/api/generated/timeCalendar.schemas"
import { customFetch } from "@/api/mutator"
import { db, eq, syncStorage, userCalendars } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { inAccount } from "@/test-support/in-account"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { createTestQueryClient } from "@/test-support/query-client"
import {
  applyToPhone,
  readQueue,
  SIGNED_IN,
  signIn,
} from "@/test-support/sync-memory"
import { insertCalendars } from "@/test-support/task-database"

import { useAddCalendar } from "./add-calendar"
import { findAll, remove, updateNames } from "./repository"

// Whose name the student types when they import a calendar, on a real database.
// Only the server is false.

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
const NOW = "2026-12-24T09:00:00.000Z"
const LINK = "https://example.com/cal.ics"

let database: NodeExpoDatabase
let onServer: CalendarForPublic | null
let isReadFailing: boolean

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  onServer = null
  isReadFailing = false
  // The server keeps the name it is sent, without the blanks around it.
  mockFetch
    .mockReset()
    .mockImplementation(
      async (_path: string, { method, body }: RequestInit) => {
        if (method === "POST") {
          const { name } = JSON.parse(body as string) as { name: string }
          onServer = {
            id: "cal-new",
            token: "token-new",
            name: name.trim(),
            schoolName: "School",
            schoolId: "school-1",
            lastUpdatedAt: NOW,
            createdAt: NOW,
          } as CalendarForPublic
          return { token: "token-new" }
        }
        if (isReadFailing) throw new Error("offline")
        return onServer
      },
    )
})

afterEach(() => queries.clear())

async function openImport(
  state: (typeof STATES)[keyof typeof STATES] | undefined,
  missing?: string,
) {
  const { result } = await renderHook(() => useAddCalendar(missing), {
    wrapper: ({ children }) => {
      const screen = <queries.wrapper>{children}</queries.wrapper>
      return state ? inAccount(screen, { state }) : screen
    },
  })
  /** Answers with the error, or null. */
  return async (name = "Mine") => {
    let failure: unknown = null
    await act(async () => {
      await result.current
        .addCalendarFromUrl(LINK, { name, schoolId: "school-1" })
        .catch((error: unknown) => (failure = error))
    })
    return failure
  }
}

const posted = () =>
  mockFetch.mock.calls
    .filter(([, { method }]) => method === "POST")
    .map(([path, { body }]) => [path, body])

const body = (name: string) =>
  JSON.stringify({ url: LINK, name, customData: null, schoolId: "school-1" })

const held = () =>
  db
    .select()
    .from(userCalendars)
    .all()
    .map(({ id, name, serverName }) => ({ id, name, serverName }))

const MINE = { id: "cal-new", name: "Mine", serverName: "" }

describe.each([
  ["no account is given to the app", undefined],
  ["signed out", STATES.signedOut],
  ["the account was deleted, nothing remembered", STATES.accountDeleted],
  ["the question of joining is still open", STATES.joining],
] as const)("without the data of an account: %s", (_, state) => {
  it("sends the same request as always, with the name", async () => {
    await (
      await openImport(state)
    )()
    expect(posted()).toEqual([["/calendars", body("Mine")]])
    expect(held()).toEqual([{ ...MINE, serverName: "Mine" }])
  })
})

describe.each([
  ["signed in", STATES.upToDate, { status: "on" }],
  ["offline", STATES.offline, { status: "on" }],
  ["the session ended", STATES.sessionEnded, { status: "on" }],
  // Each half of the condition alone.
  ["signed in, nothing remembered yet", STATES.upToDate, null],
  ["signed out, data kept", STATES.signedOut, { status: "kept" }],
  ["account deleted", STATES.accountDeleted, { status: "deleted" }],
  ["kept, before the account is read", undefined, { status: "kept" }],
] as const)("with the data of an account: %s", (_, state, memory) => {
  it("sends an empty name, and keeps the typed one here", async () => {
    if (memory) await signIn(memory)
    await (
      await openImport(state)
    )()
    expect(posted()).toEqual([["/calendars", body("")]])
    expect(JSON.stringify(mockFetch.mock.calls)).not.toContain("Mine")
    expect(held()).toEqual([MINE])
    await updateNames([{ id: "cal-new", name: "" }])
    expect(held()).toEqual([MINE])
  })
})

describe("signed in", () => {
  beforeEach(() => signIn())

  it("stays without a name when nothing was typed", async () => {
    await (
      await openImport(STATES.upToDate)
    )("")
    expect(held()).toEqual([{ ...MINE, name: "" }])
  })

  it("keeps the name at a sign-out that keeps the data, and after a deleted account", async () => {
    await (
      await openImport(STATES.upToDate)
    )()
    expect(await readQueue()).toEqual([
      expect.stringMatching(/^create calendar \S+/),
    ])
    for (const status of ["kept", "deleted"] as const) {
      await signIn({ status })
      await updateNames([{ id: "cal-new", name: "" }])
      expect(held()).toEqual([MINE])
    }
    await applyToPhone({ do: "erase", parts: ["memory"] })
    await updateNames([{ id: "cal-new", name: "" }])
    expect(held()).toEqual([MINE])
  })

  it("keeps the name when the import is tried again after a sign-out", async () => {
    isReadFailing = true
    const importLink = await openImport(STATES.upToDate)
    expect(await importLink()).toEqual(new Error("offline"))
    await applyToPhone({ do: "erase", parts: ["memory"] })
    isReadFailing = false
    await importLink()
    expect(posted()).toHaveLength(1)
    expect(held()).toEqual([MINE])
  })

  it("shows the typed name on a second device of the account", async () => {
    await (
      await openImport(STATES.upToDate)
    )()
    const requests: SyncRequest[] = []
    const startApp = async () => {
      const client = createSyncClient({
        storage: syncStorage,
        compare,
        server: SIGNED_IN.server,
        whenDeleted: "keepData",
        format: PHONE_SYNC_FORMAT,
        platform: {
          now: Date.now,
          newId: () => globalThis.crypto.randomUUID(),
          random: () => 0.5,
        },
        network: {
          sync: (request) => {
            requests.push(request)
            return Promise.resolve({ status: "ok", answer: answerTo(requests) })
          },
          readAccount: () =>
            Promise.resolve({ status: "none", isOffline: true }),
          startAccount: () =>
            Promise.resolve({ status: "none", isOffline: true }),
          matchCalendars: () =>
            Promise.resolve({ status: "ok", answer: { matches: [] } }),
        },
      })
      await client.start()
      await client.syncNow()
    }
    await startApp()
    expect(requests[0]!.changes).toEqual([
      expect.objectContaining({
        set: { name: "Mine", visible: true },
        link: "token-new",
      }),
    ])

    clearAppDatabase(database)
    await signIn({ position: 0 })
    await startApp()
    expect(held()).toEqual([MINE])
  })
})

/** The first device creates the calendar, and every device receives it. */
function answerTo(requests: readonly SyncRequest[]): SyncAnswer {
  const change = requests[0]!.changes[0]!
  const isNew = requests.length === 1
  return {
    epoch: "epoch-1",
    restart: false,
    restores: isNew ? null : [],
    results: isNew ? [{ id: change.id, status: "ok", version: 13 }] : [],
    records: [
      {
        kind: "calendar",
        record: change.record,
        version: 13,
        fields: change.set,
        calendar: onServer,
      },
    ],
    position: 13,
    more: false,
    count: 1,
  } as SyncAnswer
}

describe("adding a missing calendar again, whose shared name is not known", () => {
  const importAgain = async (
    state: (typeof STATES)[keyof typeof STATES] | undefined,
  ) => {
    const [missing] = await findAll()
    return openImport(state, missing!.subscriptionId)
  }

  beforeEach(() => {
    insertCalendars("cal-1")
    db.update(userCalendars)
      .set({
        name: "My own name",
        token: "",
        serverName: null,
        subscriptionId: "subscription-1",
        unavailableSince: NOW,
      })
      .where(eq(userCalendars.id, "cal-1"))
      .run()
  })

  it.each([
    ["signed in", STATES.upToDate, { status: "on" }],
    ["data kept", STATES.signedOut, { status: "kept" }],
    ["account deleted and forgotten", undefined, null],
  ] as const)("sends an empty name: %s", async (_, state, memory) => {
    if (memory) await signIn(memory)
    await (
      await importAgain(state)
    )("Typed again")
    expect(posted()).toEqual([["/calendars", body("")]])
    expect(held()).toEqual([{ ...MINE, name: "My own name" }])
  })

  it("keeps the typed name here when the missing one was removed meanwhile", async () => {
    await signIn()
    const importLink = await importAgain(STATES.upToDate)
    await remove("cal-1")
    await importLink("Typed again")
    expect(posted()).toEqual([["/calendars", body("")]])
    expect(held()).toEqual([{ ...MINE, name: "Typed again" }])
  })
})

it("sends nothing when the phone cannot say whose name it is", async () => {
  const importLink = await openImport(STATES.signedOut)
  const select = jest.spyOn(db, "select").mockImplementation(() => {
    throw new Error("sqlite boom")
  })
  expect(await importLink()).toEqual(new Error("sqlite boom"))
  select.mockRestore()
  expect(mockFetch).not.toHaveBeenCalled()
})
