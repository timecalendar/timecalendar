/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { syncStorage, writeStudentEdits } from "@/db"
import { eraseIdentity } from "@/features/account/data/session/identity"
import { type AppUnderTest, openApp } from "@/test-support/account-phone"
import {
  type AccountServers,
  createAccountServers,
  type Student,
  toResponse,
} from "@/test-support/account-servers"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { resetLoginServer } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { createDeletion } from "./deletion"
import { createServerCalls } from "./server-calls"

// The real session, engine and storage of a phone, and the calls that leave with them.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student
let tom: Student
let app: AppUnderTest

const settle = () => jest.advanceTimersByTimeAsync(10_000)

const serve = (url: unknown, init?: RequestInit) =>
  Promise.resolve(servers.serve(String(url), init))

const ofLeaving = () =>
  servers.requests.filter(
    ({ route }) => route.startsWith("DELETE") || route.endsWith("others"),
  )

const readAccount = async () => {
  const { memory } = await syncStorage.read([])
  return memory?.status === "on" ? memory.account : null
}

/** What the sheet of the deletion sends. */
const toDelete = async () => ({
  account: (await readAccount()) ?? "",
  appleConfirmation: null,
})

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  clearAppDatabase(database)
  resetLoginServer()
  eraseIdentity()
  onlineManager.setOnline(true)
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  tom = servers.createStudent("tom", IDENTITIES.email)
  jest.spyOn(globalThis, "fetch").mockImplementation(serve)
  app = await openApp()
})

afterEach(() => {
  app.stop()
  jest.useRealTimers()
})

/** Léa uses this phone, with an event in her account. */
async function join() {
  writeStudentEdits([
    {
      do: "create",
      kind: "personalEvent",
      record: "event-lea",
      fields: {
        title: "Dentiste",
        color: "#112233",
        time: {
          startsAt: "2027-01-11T08:00:00Z",
          endsAt: "2027-01-11T10:00:00Z",
        },
      },
    },
  ])
  await app.signIn(lea)
  await settle()
  app.joining.answer("add")
  await settle()
  expect(app.joining.getState().step).toBe("done")
  return createServerCalls(app.session)
}

describe("signing out the other devices", () => {
  it("names the account of this phone, and keeps its session alone", async () => {
    const calls = await join()
    const other = lea.open().session.refreshToken
    const { refreshToken } = (await app.session.read())!
    expect(await calls.signOutOthers()).toEqual({
      status: "ok",
      answer: { currentSessionKept: true },
    })
    expect(ofLeaving()).toEqual([
      expect.objectContaining({ body: { account: await readAccount() } }),
    ])
    expect(servers.isOpen(other)).toBe(false)
    expect(servers.isOpen(refreshToken)).toBe(true)
  })

  it("does not take the page of a hotel Wi-Fi for an answer", async () => {
    const calls = await join()
    jest
      .mocked(globalThis.fetch)
      .mockImplementation(async () => toResponse(200, { login: "/wifi" }))
    const answer = { status: "none", isOffline: false }
    expect(await calls.signOutOthers()).toEqual(answer)
    expect(await calls.deleteAccount(await toDelete())).toEqual(answer)
  })
})

describe("deleting the account", () => {
  it("deletes it on the server, and keeps every item on the phone", async () => {
    const server = {
      ...(await join()),
      confirmWithApple: () => Promise.resolve({ status: "failed" } as const),
    }
    const account = await readAccount()
    const deletion = createDeletion({
      client: app.account.client,
      server,
      method: "google",
    })
    deletion.confirm()
    await settle()
    expect(deletion.getState()).toEqual({
      step: "done",
      needsAppleSteps: false,
    })
    expect(ofLeaving()).toEqual([
      expect.objectContaining({
        route: "DELETE /v1/account",
        body: { appleConfirmation: null, account },
        error: null,
      }),
    ])
    expect(servers.model.readAccount(lea.identity.person)).toMatchObject({
      answer: { status: "closed" },
    })
    expect(app.session.getState().status).toBe("signedOut")
    const { records } = await syncStorage.read("all")
    expect(records.map(({ fields }) => fields.title)).toEqual(["Dentiste"])
  })

  it("asks to sign in again when the session is over", async () => {
    const calls = await join()
    servers.endSession((await app.session.read())!.refreshToken)
    await jest.advanceTimersByTimeAsync(600_000)
    expect(await calls.deleteAccount(await toDelete())).toMatchObject({
      status: "error",
      code: "UNAUTHENTICATED",
    })
    expect(ofLeaving()).toEqual([])
  })

  it("says that nothing was asked without a network", async () => {
    const calls = await join()
    onlineManager.setOnline(false)
    jest
      .mocked(globalThis.fetch)
      .mockRejectedValue(new TypeError("Network request failed"))
    expect(await calls.deleteAccount(await toDelete())).toEqual({
      status: "none",
      isOffline: true,
    })
  })

  it("never deletes the account of somebody else, signed in over this data", async () => {
    const calls = await join()
    await app.session.forget()
    await app.signIn(tom)
    await settle()
    expect(app.joining.getState().step).toBe("ask")
    servers.model.startAccount(tom.identity.person, {
      person: tom.identity.person,
    })
    const answer = await calls.deleteAccount(await toDelete())
    expect(answer).toMatchObject({ code: "ACCOUNT_NOT_STARTED" })
    for (const { identity } of [lea, tom])
      expect(servers.model.readAccount(identity.person)).toMatchObject({
        answer: { status: "open" },
      })
  })

  it("signs nobody out for a phone that has no account", async () => {
    const calls = createServerCalls(app.session)
    expect(await calls.signOutOthers()).toMatchObject({
      code: "ACCOUNT_NOT_STARTED",
    })
    expect(ofLeaving()).toEqual([])
  })

  /** Our server deletes the account of Léa at once, and its answer comes with `arrive`. */
  async function askLate() {
    const server = {
      ...(await join()),
      confirmWithApple: () => Promise.resolve({ status: "failed" } as const),
    }
    let arrive = () => {}
    const held = new Promise<void>((resolve) => {
      arrive = resolve
    })
    jest.mocked(globalThis.fetch).mockImplementation(async (url, init) => {
      const answer = await serve(url, init)
      if (init?.method === "DELETE") await held
      return answer
    })
    const { client } = app.account
    const deletion = createDeletion({ client, server, method: "google" })
    deletion.confirm()
    await settle()
    expect(deletion.getState().step).toBe("deleting")
    expect(servers.model.readAccount(lea.identity.person)).toMatchObject({
      answer: { status: "closed" },
    })
    return {
      deletion,
      arrive: async () => {
        arrive()
        await settle()
      },
    }
  }

  const titlesHere = async () =>
    (await syncStorage.read("all")).records.map(({ fields }) => fields.title)

  it("answers late, while Tom is asked: his question goes on, and [Cancel] says it", async () => {
    const { deletion, arrive } = await askLate()
    await app.signIn(tom)
    await settle()
    await arrive()
    expect(deletion.getState().step).toBe("over")
    expect(app.session.getState()).toMatchObject({ status: "signedIn" })
    expect(app.joining.getState().step).toBe("ask")
    app.joining.cancel()
    await settle()
    expect(app.account.client.getState().status).toBe("accountDeleted")
    expect(await titlesHere()).toEqual(["Dentiste"])
  })

  it("answers late, after Tom joined: nothing of his changes", async () => {
    const { deletion, arrive } = await askLate()
    await app.signIn(tom)
    await settle()
    app.joining.answer("add")
    await settle()
    const account = await readAccount()
    await arrive()
    expect(deletion.getState().step).toBe("over")
    expect(app.session.getState()).toMatchObject({ status: "signedIn" })
    expect(app.account.client.getState().status).toBe("upToDate")
    expect(await readAccount()).toBe(account)
    expect(servers.model.readAccount(tom.identity.person)).toMatchObject({
      answer: { status: "open", account: { id: account } },
    })
    expect(await titlesHere()).toEqual(["Dentiste"])
  })
})
