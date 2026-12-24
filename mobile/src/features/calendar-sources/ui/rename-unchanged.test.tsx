/** @jest-environment ./jest/node-environment.js */

import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from "@testing-library/react-native"
import type { SyncState } from "@timecalendar/client-core/sync"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { AccessibilityInfo } from "react-native"

import { customFetch } from "@/api/mutator"
import { db, eq, userCalendars } from "@/db"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { inAccount } from "@/test-support/in-account"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { createTestQueryClient } from "@/test-support/query-client"
import { readQueue, signIn } from "@/test-support/sync-memory"
import { insertCalendars } from "@/test-support/task-database"

import { RenameCalendarDialog } from "./rename-calendar-dialog"

// Opening the name and saving it as it is, on a real database. Only the request itself
// is replaced.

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
const onClose = jest.fn()
let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  insertCalendars("cal-1")
  onClose.mockClear()
  mockFetch.mockReset().mockResolvedValue({ name: "As the server says" })
})
afterEach(() => queries.clear())

const readCalendar = () => db.select().from(userCalendars).get()!

async function openRename(state?: SyncState) {
  const { id, token, name } = readCalendar()
  const dialog = (
    <RenameCalendarDialog
      calendar={{
        id,
        token,
        name,
        schoolName: undefined,
        schoolId: undefined,
        lastUpdatedAt: new Date(),
        createdAt: new Date(),
        visible: true,
      }}
      onClose={onClose}
    />
  )
  return render(state ? inAccount(dialog, { state }) : dialog, {
    wrapper: queries.wrapper,
  })
}

const save = (view: RenderResult) =>
  act(async () => {
    await fireEvent.press(view.getByTestId("user-calendar-rename-save"))
  })

/** The own name of a student whose account is gone, and whose message is closed. */
function forgetAccount(): void {
  db.update(userCalendars)
    .set({ name: "Mine", serverName: "Shared" })
    .where(eq(userCalendars.id, "cal-1"))
    .run()
}

interface Student {
  who: string
  state?: SyncState
  prepare?: () => void | Promise<void>
}

const STUDENTS: Student[] = [
  { who: "without an account" },
  { who: "with an account", state: STATES.upToDate, prepare: () => signIn() },
  { who: "after a deleted account", prepare: forgetAccount },
]

describe.each(STUDENTS)("$who", ({ state, prepare }) => {
  it("saving the name as it was sends nothing, writes nothing and says nothing", async () => {
    await prepare?.()
    const before = dump(database)
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")
    announce.mockClear()
    const view = await openRename(state)
    await save(view)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockFetch).not.toHaveBeenCalled()
    expect(dump(database)).toEqual(before)
    expect(await readQueue()).toEqual([])
    expect(announce).not.toHaveBeenCalled()
  })
})

it("a name typed after a deleted account changes the shared one, as for every student without an account", async () => {
  forgetAccount()
  const view = await openRename()
  await act(async () => {
    await fireEvent.changeText(
      view.getByTestId("user-calendar-rename-input"),
      "For everybody",
    )
  })
  await save(view)
  expect(mockFetch.mock.calls).toEqual([
    [
      "/v1/calendars/token-cal-1",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ name: "For everybody" }),
      }),
    ],
  ])
  expect(readCalendar()).toMatchObject({
    name: "As the server says",
    serverName: "As the server says",
  })
})
