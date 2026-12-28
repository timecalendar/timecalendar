/** @jest-environment ./jest/node-environment.js */

import type { StoredPart, SyncOperation } from "@timecalendar/client-core/sync"

import { getDataRemoval, setDataRemoval } from "@/config/data-removal"
import { classMarks, db, syncState, writeSyncOperations } from "@/db"
import * as Storage from "@/storage"
import { getString, remove, setString, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { erasePhone } from "./erase-phone"
import {
  closeAccountDeleted,
  leaveData,
  mustEraseAtStart,
  removeData,
} from "./leaving"
import { endPhoneSession, getSignIn, isOtherSignIn } from "./phone-session"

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
jest.mock("./erase-phone", () => ({
  erasePhone: jest.fn(() => Promise.resolve()),
}))
jest.mock("./phone-session", () => ({
  endPhoneSession: jest.fn(() => Promise.resolve()),
  getSignIn: jest.fn(() => "léa"),
  isOtherSignIn: jest.fn(() => false),
}))

const journal = () => getString(STORAGE_KEYS.accountLeaving)

let database: NodeExpoDatabase

const remember = (status: "on" | "kept" | "deleted" | null) => {
  clearAppDatabase(database)
  if (status === null) return
  db.insert(syncState)
    .values({ id: 1, memory: JSON.stringify({ status }) })
    .run()
}

/** An engine that writes what it decided, then says it is done. */
const engineThatWrites =
  (...operations: SyncOperation[]) =>
  () => {
    writeSyncOperations(operations)
    return Promise.resolve({ step: "done" } as const)
  }

const EVERY_PART = Object.keys({
  records: true,
  queue: true,
  memory: true,
  download: true,
  offers: true,
  setAside: true,
} satisfies Record<StoredPart, true>) as StoredPart[]
const ERASE_ALL: SyncOperation = { do: "erase", parts: EVERY_PART }

const markClass = (uid: string) =>
  writeSyncOperations([
    { do: "put", kind: "classMark", record: uid, fields: { hidden: true } },
  ])
const markedClasses = () =>
  db
    .select()
    .from(classMarks)
    .all()
    .map(({ key }) => key)

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  jest.clearAllMocks()
  setDataRemoval("none")
  remove(STORAGE_KEYS.accountLeaving)
  remember("on")
})

describe("removing the data", () => {
  it("erases nothing while the engine asks a question", async () => {
    const answer = { step: "ask", list: { count: 1 } } as const
    await expect(removeData(() => Promise.resolve(answer))).resolves.toBe(
      answer,
    )
    expect(erasePhone).not.toHaveBeenCalled()
    expect(endPhoneSession).not.toHaveBeenCalled()
    expect(getDataRemoval()).toBe("none")
    expect(journal()).toBeUndefined()
  })

  it("erases nothing when the engine fails", async () => {
    await expect(
      removeData(() => Promise.reject(new Error("disk full"))),
    ).rejects.toThrow("disk full")
    expect(erasePhone).not.toHaveBeenCalled()
    expect(journal()).toBeUndefined()
  })

  it("erases all the rest once the engine has erased", async () => {
    markClass("of the account")
    await removeData(engineThatWrites(ERASE_ALL))
    expect(markedClasses()).toEqual([])
    expect(endPhoneSession).toHaveBeenCalledTimes(1)
    expect(erasePhone).toHaveBeenCalledTimes(1)
    expect(journal()).toBeUndefined()
  })

  it.each([
    ["the engine had erased", null, true],
    ["the engine had not: the edits are still here", "on", false],
  ] as const)("cut, at the next start: %s", async (_, status, erases) => {
    let before: string | undefined
    await removeData(() => {
      before = journal()
      return Promise.resolve({ step: "ask" } as const)
    })
    setString(STORAGE_KEYS.accountLeaving, before!)
    if (status === null) writeSyncOperations([ERASE_ALL])
    expect(mustEraseAtStart()).toBe(erases)
    expect(journal() === undefined).toBe(!erases)
  })

  it("left by a removal that did not happen, erases nothing once the account is forgotten", async () => {
    remember("deleted")
    setString(STORAGE_KEYS.accountLeaving, "removing")
    const client = {
      closeAccountDeleted: jest.fn(() => Promise.resolve(remember(null))),
    }
    // A full phone refuses to remove the word, without an error.
    const full = jest
      .spyOn(Storage, "remove")
      .mockImplementationOnce(() => undefined)
    await expect(closeAccountDeleted(client)).rejects.toThrow()
    expect(client.closeAccountDeleted).not.toHaveBeenCalled()
    expect(mustEraseAtStart()).toBe(false)

    setString(STORAGE_KEYS.accountLeaving, "removing")
    await closeAccountDeleted(client)
    expect(client.closeAccountDeleted).toHaveBeenCalledTimes(1)
    expect(journal()).toBeUndefined()
    expect(mustEraseAtStart()).toBe(false)
    full.mockRestore()
  })

  it("cut while it erased, is finished at the next start", () => {
    setString(STORAGE_KEYS.accountLeaving, "erasing")
    expect(mustEraseAtStart()).toBe(true)
  })

  it("begun while a sign-out of before still ends, is not forgotten", async () => {
    let end = (): void => undefined
    const slowly = () =>
      new Promise<void>((resolve) => {
        end = resolve
      })
    // The end that the start of the app finishes.
    remember("deleted")
    setString(STORAGE_KEYS.accountLeaving, 'signingOut "léa"')
    jest.mocked(endPhoneSession).mockImplementationOnce(slowly)
    expect(mustEraseAtStart()).toBe(false)
    setString(STORAGE_KEYS.accountLeaving, "erasing")
    end()
    await new Promise(setImmediate)
    expect(journal()).toBe("erasing")

    // The end that the student asked for.
    jest.mocked(endPhoneSession).mockImplementationOnce(slowly)
    const leaving = leaveData(() => Promise.resolve({ step: "done" } as const))
    await new Promise(setImmediate)
    setString(STORAGE_KEYS.accountLeaving, "erasing")
    end()
    await leaving
    expect(journal()).toBe("erasing")
  })
})

describe("keeping the data", () => {
  it("changes no row, no key, and ends the session only", async () => {
    setString(STORAGE_KEYS.hiddenEvents, "filled")
    const before = dump(database)
    await leaveData(() => Promise.resolve({ step: "done" } as const))
    expect(dump(database)).toEqual(before)
    expect(getString(STORAGE_KEYS.hiddenEvents)).toBe("filled")
    expect(endPhoneSession).toHaveBeenCalledTimes(1)
    expect(erasePhone).not.toHaveBeenCalled()
    expect(getDataRemoval()).toBe("none")
    expect(journal()).toBeUndefined()
  })

  it("leaves the session of somebody who signed in meanwhile", async () => {
    jest.mocked(isOtherSignIn).mockReturnValueOnce(true)
    await leaveData(engineThatWrites())
    expect(isOtherSignIn).toHaveBeenCalledWith("léa")
    expect(endPhoneSession).not.toHaveBeenCalled()
    expect(journal()).toBeUndefined()
  })

  it("is signed out even when the token cannot be erased, and tries at the next start", async () => {
    jest.mocked(endPhoneSession).mockRejectedValueOnce(new Error("locked"))
    const done = { step: "done" } as const
    await expect(leaveData(() => Promise.resolve(done))).resolves.toBe(done)
    expect(journal()).toBe('signingOut "léa"')
    remember("kept")
    expect(mustEraseAtStart()).toBe(false)
    expect(endPhoneSession).toHaveBeenCalledTimes(2)
  })

  it.each([
    ["the engine had signed out: the session ends", "kept", 1],
    ["the engine had not: the student is still signed in", "on", 0],
  ] as const)("cut, at the next start: %s", async (_, status, ends) => {
    setString(STORAGE_KEYS.accountLeaving, 'signingOut "léa"')
    remember(status)
    expect(mustEraseAtStart()).toBe(false)
    expect(endPhoneSession).toHaveBeenCalledTimes(ends)
    await Promise.resolve()
    await Promise.resolve()
    expect(journal()).toBeUndefined()
  })

  it.each([
    ["for Léa, with Tom here", 'signingOut "léa"', "tom", 0],
    ["with nobody, with Tom here", "signingOut null", "tom", 0],
    ["with nobody, and nobody is here", "signingOut null", null, 1],
    ["by a version that did not say for whom", "signingOut", "tom", 1],
  ])("cut, ends only its own sign-in: %s", (_, word, here, ends) => {
    setString(STORAGE_KEYS.accountLeaving, word)
    remember("kept")
    jest.mocked(getSignIn).mockReturnValueOnce(here)
    expect(mustEraseAtStart()).toBe(false)
    expect(endPhoneSession).toHaveBeenCalledTimes(ends)
  })
})

describe("putting back the copy set aside", () => {
  beforeEach(() => {
    markClass("from before")
    writeSyncOperations([
      { do: "setAside", savedAt: "2026-12-24T08:00:00.000Z" },
      { do: "erase", parts: ["records"] },
    ])
    markClass("of the account")
  })

  it("shows the data from before, signed out, and erases nothing else", async () => {
    setString(STORAGE_KEYS.hiddenEvents, "filled")
    await leaveData(engineThatWrites({ do: "putBack" }))
    expect(markedClasses()).toEqual(["from before"])
    expect(db.select().from(syncState).all()).toEqual([])
    expect(getString(STORAGE_KEYS.hiddenEvents)).toBe("filled")
    expect(endPhoneSession).toHaveBeenCalledTimes(1)
    expect(erasePhone).not.toHaveBeenCalled()
    expect(journal()).toBeUndefined()
  })

  it("cut just after, ends the session at the next start and keeps the data", () => {
    setString(STORAGE_KEYS.accountLeaving, "signingOut")
    writeSyncOperations([{ do: "putBack" }])
    expect(mustEraseAtStart()).toBe(false)
    expect(endPhoneSession).toHaveBeenCalledTimes(1)
    expect(markedClasses()).toEqual(["from before"])
  })
})

it("does nothing at the start of a phone where nobody left", () => {
  expect(mustEraseAtStart()).toBe(false)
  expect(endPhoneSession).not.toHaveBeenCalled()
})
