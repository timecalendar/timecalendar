/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"

import { closedAccountControllerWasAccountDeleted } from "@/api/generated/accounts/accounts"
import { ApiError } from "@/api/mutator"
import { db, syncState } from "@/db"
import {
  clearAppDatabase,
  clientOf,
  migrateAppDatabase,
} from "@/test-support/app-database"

import { explainEnding } from "./ending"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/api/generated/accounts/accounts", () => ({
  closedAccountControllerWasAccountDeleted: jest.fn(),
}))

const ask = jest.mocked(closedAccountControllerWasAccountDeleted)
const ACCOUNT = "5b0b7c52-2f0e-4d0e-9a53-000000000001"

const deleted = { closed: true, reason: null, at: null } as never
const open = { closed: false } as never

let stop = () => {}

function start() {
  const told: string[] = []
  const tell = (what: string) => () => {
    told.push(what)
    return Promise.resolve()
  }
  stop = explainEnding({
    sessionEnded: tell("session ended"),
    accountDeleted: tell("deleted"),
  })
  return told
}

const join = () =>
  db.insert(syncState).values({
    id: 1,
    memory: JSON.stringify({ status: "on", account: ACCOUNT }),
  })

beforeAll(async () => void (await migrateAppDatabase()))

beforeEach(() => {
  ask.mockReset()
  onlineManager.setOnline(true)
})

afterEach(() => {
  stop()
  clearAppDatabase(clientOf(db))
})

const settle = async () => {
  for (let turn = 0; turn < 5; turn++)
    await new Promise((resolve) => setImmediate(resolve))
}

it("says deleted when our server says so", async () => {
  await join()
  ask.mockResolvedValue(deleted)
  const told = start()
  await settle()
  expect(ask).toHaveBeenCalledWith(ACCOUNT)
  expect(told).toEqual(["deleted"])
})

it("says that the session ended when the account is there", async () => {
  await join()
  ask.mockResolvedValue(open)
  const told = start()
  await settle()
  expect(told).toEqual(["session ended"])
})

it("asks nobody when this phone never joined an account", async () => {
  const told = start()
  await settle()
  expect(ask).not.toHaveBeenCalled()
  expect(told).toEqual(["session ended"])
})

it("says ended without an answer, and asks again with the network", async () => {
  await join()
  ask.mockRejectedValueOnce(new ApiError(503, { code: "NOT_OFFERED" }))
  const told = start()
  await settle()
  expect(told).toEqual(["session ended"])

  ask.mockResolvedValue(deleted)
  onlineManager.setOnline(false)
  onlineManager.setOnline(true)
  await settle()
  expect(told).toEqual(["session ended", "deleted"])
})

it("asks again when the phone could not read which account it held", async () => {
  await join()
  ask.mockResolvedValue(deleted)
  jest.spyOn(db, "select").mockImplementationOnce(() => {
    throw new Error("database is locked")
  })
  const told = start()
  await settle()
  expect(ask).not.toHaveBeenCalled()
  expect(told).toEqual(["session ended"])

  onlineManager.setOnline(false)
  onlineManager.setOnline(true)
  await settle()
  expect(told).toEqual(["session ended", "deleted"])
})

it("says nothing more once the student signed in again", async () => {
  await join()
  ask.mockResolvedValue(deleted)
  const told = start()
  stop()
  await settle()
  expect(told).toEqual([])
})
