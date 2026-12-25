/** @jest-environment ./jest/node-environment.js */
import { renderHook } from "@testing-library/react-native"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"
import { Alert } from "react-native"

import { getDataRemoval, setDataRemoval } from "@/config/data-removal"
import {
  db,
  personalEvents,
  setAsideRows,
  syncState,
  syncStorage,
  writeStudentEdits,
} from "@/db"
import { eraseIdentity } from "@/features/account/data/session/identity"
import { useConfirmRemoval } from "@/features/account/ui/leaving/use-confirm-removal"
import {
  type AppUnderTest,
  openApp,
  readDisk,
} from "@/test-support/account-phone"
import {
  type AccountServers,
  createAccountServers,
  type Student,
} from "@/test-support/account-servers"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { resetLoginServer, secureStoreMock } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { insertPersonalEvent } from "@/test-support/task-database"

import { createDeletion } from "./deletion"
import { erasePhone } from "./erase-phone"
import { putBackCopy } from "./put-back"
import { createSignOut, type SignOutChoice } from "./sign-out"

// A question about the data of this phone stays open while somebody else signs in: the
// real session, engine and storage of a phone, and two students. The old question must
// then write nothing, and sign nobody out.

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
jest.mock("@/updates/restart-app", () => ({
  restartApp: jest.fn(() => Promise.resolve()),
}))
// It closes the database, and each test reads it after.
jest.mock("./erase-phone", () => ({
  erasePhone: jest.fn(() => Promise.resolve()),
}))

const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student
let tom: Student
let zoe: Student
let app: AppUnderTest

beforeAll(async () => {
  database = await migrateAppDatabase()
  // The one of a phone answers later, never before the work that is under way here.
  const save =
    secureStoreMock.setItemAsync.getMockImplementation() as unknown as (
      ...given: unknown[]
    ) => Promise<void>
  secureStoreMock.setItemAsync.mockImplementation(async (...given) => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await save(...given)
  })
})
beforeEach(() => {
  jest.mocked(erasePhone).mockClear()
  alert.mockClear()
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  jest.spyOn(console, "error").mockImplementation(() => undefined)
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
  newPhone()
})
afterEach(() => {
  app.stop()
  jest.useRealTimers()
})

function newPhone(): void {
  setDataRemoval("none")
  clearAppDatabase(database)
  resetLoginServer()
  eraseIdentity()
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  tom = servers.createStudent("tom", IDENTITIES.email)
  zoe = servers.createStudent("zoe", IDENTITIES.google)
}

const settle = () => jest.advanceTimersByTimeAsync(10_000)

async function ended<T>(work: Promise<T>): Promise<T> {
  await settle()
  return work
}

const signIn = (student: Student) => ended(app.signIn(student))

const add = (record: string) =>
  writeStudentEdits([
    {
      do: "create",
      kind: "personalEvent",
      record,
      fields: {
        title: record,
        color: "#112233",
        time: {
          startsAt: "2027-01-11T08:00:00Z",
          endsAt: "2027-01-11T10:00:00Z",
        },
      },
    },
  ])

const eventsHere = () =>
  db
    .select()
    .from(personalEvents)
    .all()
    .map(({ uid }) => uid)
    .sort()

const eventsSetAside = () =>
  db
    .select()
    .from(setAsideRows)
    .all()
    .filter(({ tableName }) => tableName === "personal_events")
    .map(({ content }) => (JSON.parse(content) as { uid: string }).uid)
    .sort()

const readDataHere = () => ({
  events: eventsHere(),
  status: (
    JSON.parse(db.select().from(syncState).get()?.memory ?? "null") as {
      status: string
    } | null
  )?.status,
})

/** An empty account, and the events of the phone in a copy. */
async function joinWithoutAdding(student: Student) {
  await signIn(student)
  await answerJoining("doNotAdd")
}

async function answerJoining(choice: "add" | "doNotAdd") {
  app.joining.answer(choice)
  await settle()
  expect(app.joining.getState().step).toBe("done")
  app.joining.leave()
  await settle()
}

/** Léa has an account, a copy of yesterday, and an event that cannot leave. */
async function openPhoneOfLea() {
  insertPersonalEvent("yesterday")
  app = await openApp()
  await joinWithoutAdding(lea)
  add("in the account")
  await app.account.client.syncNow()
  await settle()
  servers.endSession((await app.session.read())!.refreshToken)
  // Until then, the access token still works.
  await jest.advanceTimersByTimeAsync(600_000)
  await app.account.client.syncNow()
  await settle()
  expect(app.session.getState().status).toBe("ended")
  add("only here")
  expect(eventsSetAside()).toEqual(["yesterday"])
}

/** Nobody is signed in, with a copy of yesterday and an event of today. */
async function openPhoneOfNobody() {
  insertPersonalEvent("yesterday")
  app = await openApp()
  await joinWithoutAdding(lea)
  await app.account.client.signOut("keep")
  await ended(app.session.forget())
  insertPersonalEvent("today")
  expect(eventsSetAside()).toEqual(["yesterday"])
}

const keepTom = () => {
  const { session, tokens } = tom.open()
  return app.session.save(session, tom.identity, tokens)
}

const expectTomHere = () =>
  expect(app.session.getState()).toMatchObject({
    status: "signedIn",
    identity: { method: tom.identity.method },
  })

/** Tom is asked what to do with the data, and his answer works. */
async function expectTomCanJoin() {
  expectTomHere()
  expect(app.joining.getState().step).toBe("ask")
  await answerJoining("add")
  expect(app.account.client.getState().status).toBe("upToDate")
}

const signOutTo = async (choice: SignOutChoice) => {
  const signOut = createSignOut(app.account.client)
  signOut.choose(choice)
  await settle()
  expect(signOut.getState().step).toBe("warn")
  return signOut
}

describe.each<SignOutChoice>(["remove", "putBack", "keep"])(
  "the warning of the sign-out sheet, for %s",
  (choice) => {
    it("does nothing once Tom has joined, and what Léa made is in the new copy", async () => {
      await openPhoneOfLea()
      const signOut = await signOutTo(choice)
      await joinWithoutAdding(tom)
      expect(eventsSetAside()).toEqual(["in the account", "only here"])
      const before = readDisk(database)
      signOut.goOn()
      await settle()
      expect(readDisk(database)).toEqual(before)
      expect(erasePhone).not.toHaveBeenCalled()
      expectTomHere()
      expect(app.account.client.getState().status).toBe("upToDate")
    })

    it("does nothing while Tom is asked, and his question still works", async () => {
      await openPhoneOfLea()
      const signOut = await signOutTo(choice)
      await signIn(tom)
      const before = readDisk(database)
      signOut.goOn()
      await settle()
      expect(readDisk(database)).toEqual(before)
      await expectTomCanJoin()
    })

    it("at any moment of a sign-in that is being kept, ends one way or the other", async () => {
      const ends = new Set<string>()
      for (let turns = -1; turns < 16; turns += 1) {
        if (turns >= 0) app.stop()
        newPhone()
        await openPhoneOfLea()
        const signOut = await signOutTo(choice)
        const before = eventsHere()
        /** When Tom arrives, Léa's answer is written already, or it never is. */
        let atArrival: ReturnType<typeof readDataHere> | null = null
        const stopWatching = app.session.subscribe(() => {
          atArrival = readDataHere()
        })
        let kept: Promise<boolean>
        if (turns < 0) {
          kept = keepTom()
          signOut.goOn()
        } else {
          signOut.goOn()
          for (let turn = 0; turn < turns; turn += 1) await Promise.resolve()
          kept = keepTom()
        }
        await settle()
        const isKept = await kept
        const isDone = signOut.getState().step === "done"
        ends.add(`${isKept ? "Tom" : "nobody"}, ${isDone ? "done" : "gone"}`)
        expect(app.session.getState().status).toBe(
          isKept ? "signedIn" : "signedOut",
        )
        stopWatching()
        if (isKept) {
          expectTomHere()
          expect(readDataHere()).toEqual(atArrival)
        }
        // What Léa asked is done before Tom is here, or not at all.
        if (!isDone) {
          expect(isKept).toBe(true)
          expect(eventsHere()).toEqual(before)
          expect(eventsSetAside()).toEqual(["yesterday"])
        }
      }
      expect(ends).toContain("Tom, gone")
      expect([...ends].some((end) => end.endsWith("done"))).toBe(true)
    })
  },
)

describe("the question of the row", () => {
  async function ask() {
    let answer = (_: boolean) => {}
    const isPutBack = putBackCopy(
      app.account.client,
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    await settle()
    return async () => {
      answer(true)
      await settle()
      return isPutBack
    }
  }

  it("does nothing while Tom is asked, and his question still works", async () => {
    await openPhoneOfNobody()
    const accept = await ask()
    await signIn(tom)
    const before = readDisk(database)
    expect(await accept()).toBe(false)
    expect(readDisk(database)).toEqual(before)
    await expectTomCanJoin()
    expect(eventsHere()).toEqual(["today"])
  })

  it.each(["add", "doNotAdd"] as const)(
    "does nothing once Tom has joined with %s",
    async (choice) => {
      await openPhoneOfNobody()
      const accept = await ask()
      await signIn(tom)
      await answerJoining(choice)
      const before = readDisk(database)
      expect(await accept()).toBe(false)
      expect(readDisk(database)).toEqual(before)
      expectTomHere()
      expect(eventsSetAside()).toEqual([
        choice === "add" ? "yesterday" : "today",
      ])
    },
  )

  it("does not open when Tom signed in before it", async () => {
    await openPhoneOfNobody()
    const confirm = jest.fn(() => Promise.resolve(true))
    const { client } = app.account
    // What waits is sent first, and that can take a while.
    let send = () => {}
    const sent = new Promise<void>((resolve) => {
      send = resolve
    })
    const isPutBack = putBackCopy(
      { ...client, prepareSignOut: () => sent.then(client.prepareSignOut) },
      confirm,
    )
    await signIn(tom)
    send()
    await settle()
    expect(await isPutBack).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
    await expectTomCanJoin()
  })

  it("puts back when the sign-in was given up", async () => {
    await openPhoneOfNobody()
    const accept = await ask()
    await signIn(tom)
    app.joining.cancel()
    await settle()
    expect(app.session.getState().status).toBe("signedOut")
    expect(await accept()).toBe(true)
    expect(eventsHere()).toEqual(["yesterday"])
  })
})

describe("the deletion of the account", () => {
  function openSheet() {
    const deleteAccount = jest.fn(() =>
      Promise.resolve({
        status: "ok",
        answer: { apple: "skipped" },
      } as const),
    )
    const deletion = createDeletion({
      client: app.account.client,
      method: "google",
      server: {
        deleteAccount,
        confirmWithApple: jest.fn(),
        signOutOthers: jest.fn(),
      },
    })
    return { deletion, deleteAccount }
  }

  it("asked for Léa, is not sent for Tom", async () => {
    await openPhoneOfLea()
    const { deletion, deleteAccount } = openSheet()
    await signIn(tom)
    const before = readDisk(database)
    deletion.confirm()
    await settle()
    expect(deleteAccount).not.toHaveBeenCalled()
    expect(readDisk(database)).toEqual(before)
    await expectTomCanJoin()
  })

  it.each(["is asked", "has joined"])(
    "answered when Tom %s, does not sign Tom out",
    async (moment) => {
      await openPhoneOfLea()
      const { deletion, deleteAccount } = openSheet()
      let arrive = () => {}
      deleteAccount.mockReturnValueOnce(
        new Promise((resolve) => {
          arrive = () => resolve({ status: "ok", answer: { apple: "skipped" } })
        }),
      )
      deletion.confirm()
      await settle()
      expect(deleteAccount).toHaveBeenCalledTimes(1)
      await signIn(tom)
      if (moment === "has joined") await answerJoining("doNotAdd")
      const before = readDisk(database)
      arrive()
      await settle()
      expect(readDisk(database)).toEqual(before)
      expectTomHere()
      if (moment === "is asked") await expectTomCanJoin()
      else expect(app.account.client.getState().status).toBe("upToDate")
    },
  )
})

describe("[Remove the data] after a deletion", () => {
  async function ask() {
    await openPhoneOfLea()
    await app.account.client.accountDeleted()
    await settle()
    expect(app.account.client.getState().status).toBe("accountDeleted")
    expect(app.session.getState().status).toBe("signedOut")
    const { result } = await renderHook(() =>
      useConfirmRemoval(app.account.client),
    )
    result.current()
    const buttons = alert.mock.lastCall![2]!
    return async () => {
      buttons.find(({ style }) => style === "destructive")!.onPress!()
      await settle()
    }
  }

  it("erases when nothing changed", async () => {
    const accept = await ask()
    await accept()
    expect(erasePhone).toHaveBeenCalledTimes(1)
    // Until the app starts again, a sign-in would leave with the data.
    expect(await ended(keepTom())).toBe(false)
    expect(app.session.getState().status).toBe("signedOut")
  })

  it.each(["is asked", "has joined"])(
    "does nothing when Tom %s",
    async (moment) => {
      const accept = await ask()
      await signIn(tom)
      if (moment === "has joined") await answerJoining("doNotAdd")
      const before = readDisk(database)
      await accept()
      expect(erasePhone).not.toHaveBeenCalled()
      expect(getDataRemoval()).toBe("none")
      expect(readDisk(database)).toEqual(before)
      if (moment === "is asked") await expectTomCanJoin()
      else expectTomHere()
    },
  )
})

describe("the question of a joining", () => {
  it.each(["add", "doNotAdd"] as const)(
    "answered with %s after another student signed in, changes nothing",
    async (choice) => {
      await openPhoneOfNobody()
      await signIn(zoe)
      expect(app.joining.getState().step).toBe("ask")
      // The sheet still shows the question of Zoé.
      void keepTom()
      await settle()
      const before = readDisk(database)
      app.joining.answer(choice)
      await settle()
      expect(readDisk(database)).toEqual(before)
      expect((await syncStorage.read([])).memory?.status).not.toBe("on")
      app.joining.begin(tom.identity)
      await settle()
      await expectTomCanJoin()
    },
  )

  it("answered while another sign-in is being kept, changes nothing", async () => {
    await openPhoneOfNobody()
    await signIn(zoe)
    expect(app.joining.getState().step).toBe("ask")
    const kept = keepTom()
    app.joining.answer("doNotAdd")
    await settle()
    expect(await kept).toBe(true)
    expect(eventsHere()).toEqual(["today"])
    expect(eventsSetAside()).toEqual(["yesterday"])
    app.joining.begin(tom.identity)
    await settle()
    await expectTomCanJoin()
  })
})
