/** @jest-environment ./jest/node-environment.js */
import { getDataRemoval, setDataRemoval } from "@/config/data-removal"
import { classMarks, db, writeSyncOperations } from "@/db"
import { getString, remove, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { createSignOut, type SignOutChoice } from "./leaving"
import { erasePhone } from "./leaving/erase-phone"
import { endPhoneSession } from "./leaving/phone-session"
import { createStandInAccount } from "./stand-in"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/features/notifications/data", () => ({
  rememberRegistrationToEnd: jest.fn(),
}))
jest.mock("@/updates/restart-app", () => ({
  restartApp: jest.fn(() => Promise.resolve()),
}))
jest.mock("./leaving/phone-session", () => ({
  endPhoneSession: jest.fn(() => Promise.resolve()),
}))
jest.mock("./leaving/erase-phone", () => ({ erasePhone: jest.fn() }))

let database: NodeExpoDatabase

const markedClasses = () =>
  db
    .select()
    .from(classMarks)
    .all()
    .map(({ key }) => key)

async function leaveWith(choice: SignOutChoice) {
  const { client, follow } = createStandInAccount(() => ({
    status: "signedIn",
    identity: { person: "1", method: "google", address: null },
  }))
  follow()
  const signOut = createSignOut(client)
  signOut.choose(choice)
  while (["sending", "leaving"].includes(signOut.getState().step))
    await new Promise((resolve) => setImmediate(resolve))
  return { client, state: signOut.getState() }
}

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  jest.clearAllMocks()
  // Erases for real: the data is gone when anything reaches it.
  jest.mocked(erasePhone).mockImplementation(() => {
    clearAppDatabase(database)
    return Promise.resolve()
  })
  clearAppDatabase(database)
  setDataRemoval("none")
  remove(STORAGE_KEYS.accountLeaving)
  writeSyncOperations([
    { do: "put", kind: "classMark", record: "math", fields: { hidden: true } },
  ])
})

it("never removes the only copy of the data", async () => {
  const { client, state } = await leaveWith("remove")
  expect(markedClasses()).toEqual(["math"])
  expect(state).toEqual({ step: "choose", hasFailed: true })
  // Still signed in, and the next start of the app has nothing to erase.
  expect(client.getState().status).toBe("paused")
  expect(endPhoneSession).not.toHaveBeenCalled()
  expect(getDataRemoval()).toBe("none")
  expect(getString(STORAGE_KEYS.accountLeaving)).toBeUndefined()
})

it.each(["keep", "putBack"] as const)(
  "signs out and keeps the data: %s",
  async (choice) => {
    const { client, state } = await leaveWith(choice)
    expect(state).toEqual({ step: "done" })
    expect(client.getState().status).toBe("signedOut")
    expect(endPhoneSession).toHaveBeenCalledTimes(1)
    expect(markedClasses()).toEqual(["math"])
  },
)

it("keeps the data when the account was deleted", async () => {
  const { client } = createStandInAccount(() => ({ status: "signedOut" }))
  await client.accountDeleted()
  expect(client.getState().status).toBe("accountDeleted")
  expect(markedClasses()).toEqual(["math"])
})
