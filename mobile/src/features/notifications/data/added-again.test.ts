/** @jest-environment ./jest/node-environment.js */

import { getToken } from "@react-native-firebase/messaging"
import { act, renderHook } from "@testing-library/react-native"
import { AppState } from "react-native"

import {
  addAgain,
  getById,
  type UserCalendar,
  upsert,
} from "@/features/calendar-sources/data/user-calendars"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { remove, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"

import { setIsActive } from "./prefs"
import { useNotificationSyncRuntime } from "./registration"
import { notificationSyncRuntime } from "./runtime-instance"

// A calendar that was added again has another id on the server. The change alerts follow
// it, from the row of a real SQLite to the request.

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
jest.mock("./permission", () => ({
  refreshNotificationPermission: () => Promise.resolve("authorized"),
  useNotificationPermissionStatus: () => "authorized",
}))

const calendar = (id: string): UserCalendar => ({
  id,
  token: `token-${id}`,
  name: id,
  schoolName: undefined,
  schoolId: undefined,
  lastUpdatedAt: new Date(),
  createdAt: new Date(),
  visible: true,
})

/** The calendars of each registration, in order. */
let registered: string[][] = []

beforeAll(async () => {
  clearAppDatabase(await migrateAppDatabase())
  for (const key of Object.values(STORAGE_KEYS)) remove(key)
  Object.defineProperty(AppState, "currentState", { value: "active" })
  jest.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    if (init?.method === "PUT" && String(url).endsWith("-subscription"))
      registered.push(
        (JSON.parse(String(init.body)) as { calendarIds: string[] })
          .calendarIds,
      )
    return Promise.resolve(new Response(null, { status: 200 }))
  })
})

afterAll(() => {
  notificationSyncRuntime.dispose()
  jest.restoreAllMocks()
})

const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

it("a calendar added again gets its change alerts under its new id", async () => {
  await upsert(calendar("other"))
  await upsert(calendar("missing"))
  const { unmount } = await renderHook(() => useNotificationSyncRuntime())
  await settle()
  expect(getToken).not.toHaveBeenCalled()
  expect(registered).toEqual([])
  await act(() => setIsActive(true))
  await settle()
  expect(getToken).toHaveBeenCalled()
  expect(registered.at(-1)?.toSorted()).toEqual(["missing", "other"])

  await commitSync([], {
    received: new Set(),
    found: new Set(["token-other"]),
    missing: new Set(["token-missing"]),
  })
  const { subscriptionId } = (await getById("missing"))!
  await addAgain(subscriptionId!, calendar("new"))
  await settle()
  expect(registered.at(-1)?.toSorted()).toEqual(["new", "other"])
  await unmount()
})
