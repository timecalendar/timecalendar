/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import { ERROR_STATUS, type SyncRequest } from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { syncStorage, writeStudentEdits } from "@/db"
import {
  type AppUnderTest,
  type Disk,
  openApp,
  readDisk,
  writeDisk,
} from "@/test-support/account-phone"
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
import { resetLoginServer, secureStoreMock } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { eraseIdentity } from "./session/identity"

// The real session, engine, storage and calls of a phone, and a server that has two
// students. The app is killed after each thing it writes and at each request: whatever
// the moment, nobody's data reaches the account of somebody else.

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
const mockStep = jest.fn()
/** A full phone refuses the next name. */
let mockRefuse = false
jest.mock("@/storage", () => {
  const storage = jest.requireActual<typeof import("@/storage")>("@/storage")
  return {
    ...storage,
    setString: (key: string, value: string) => {
      if (mockRefuse) {
        mockRefuse = false
        throw new Error("The disk is full")
      }
      storage.setString(key, value)
      mockStep()
    },
    remove: (key: string) => {
      storage.remove(key)
      mockStep()
    },
  }
})

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student
let tom: Student

/** The phone at the moment of the kill. From then on, that app has no network. */
let killed: Disk | null = null
let steps = 0
let killAt = Infinity

/** Before the server has a request: another answer, or a throw for none. */
let onRequest: (
  path: string,
) => Response | undefined | Promise<Response | undefined> = () => undefined

/** Called at the step of the kill in place of it. */
let touch: (() => void) | null = null

mockStep.mockImplementation(() => {
  steps += 1
  if (steps === killAt && touch) return touch()
  if (steps === killAt) killed = readDisk(database)
})

/** Lets all that can end without waiting end. */
const settle = () => jest.advanceTimersByTimeAsync(10_000)

const event = (record: string, title: string) =>
  ({
    do: "create",
    kind: "personalEvent",
    record,
    fields: {
      title,
      color: "#112233",
      time: {
        startsAt: "2027-01-11T08:00:00Z",
        endsAt: "2027-01-11T10:00:00Z",
      },
    },
  }) as const

const titlesHere = async () =>
  (await syncStorage.read("all")).records
    .map(({ fields }) => String(fields.title))
    .sort()

const titlesOf = ({ identity }: Student) =>
  servers.model
    .read(identity.person)
    .map(({ fields }) => String((fields as { title: unknown }).title))
    .sort()

/** A test starts an app, and gives another one the same phone. */
function begin(at = Infinity) {
  killed = null
  touch = null
  steps = 0
  killAt = at
}

async function restart(app: AppUnderTest): Promise<AppUnderTest> {
  await settle()
  app.stop()
  if (killed) writeDisk(database, killed)
  begin()
  const next = await openApp()
  await settle()
  return next
}

/** The checks of the sync, as the runner of the app asks for them. */
async function sync({ account }: AppUnderTest) {
  const ran = account.client.syncNow()
  await settle()
  await ran
}

beforeAll(async () => {
  database = await migrateAppDatabase()
  const { apply } = syncStorage
  jest.spyOn(syncStorage, "apply").mockImplementation(async (...given) => {
    const result = await apply(...given)
    mockStep()
    return result
  })
  for (const name of ["setItemAsync", "deleteItemAsync"] as const) {
    const work = secureStoreMock[name].getMockImplementation() as unknown as (
      ...given: string[]
    ) => Promise<void>
    secureStoreMock[name].mockImplementation(async (...given: unknown[]) => {
      await work(...(given as string[]))
      mockStep()
    })
  }
})

/** A new phone, and servers without any account. */
function reset() {
  begin()
  clearAppDatabase(database)
  resetLoginServer()
  eraseIdentity()
  onlineManager.setOnline(true)
  servers = createAccountServers({ pageSize: 50 })
  lea = servers.createStudent("lea", IDENTITIES.google)
  tom = servers.createStudent("tom", IDENTITIES.email)
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  reset()
  onRequest = () => undefined
  mockRefuse = false
  jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const other = await onRequest(new URL(String(input)).pathname)
    if (other) return other
    // One kill before the server reads the request, one before its answer arrives.
    mockStep()
    if (killed) throw new TypeError("Network request failed")
    const answer = servers.serve(String(input), init)
    mockStep()
    if (killed) throw new TypeError("Network request failed")
    return answer
  })
})

afterEach(() => jest.useRealTimers())

type Answer = "add" | "doNotAdd" | "cancel" | "cancelWhileReading"

const BOTH = ["Dentiste", "Oral"]

const answer = ({ joining }: AppUnderTest, how: Answer) => {
  if (how === "add" || how === "doNotAdd") joining.answer(how)
  else joining.leave()
}

const isCancelled = (how: Answer) => how.startsWith("cancel")

/** The tables of the student, and what waits to leave. */
const readTables = () => {
  const { sync_state: _, ...tables } = readDisk(database).tables
  return tables
}

/** Léa uses this phone, and has an event that has not left yet. */
async function openPhoneOfLea(): Promise<AppUnderTest> {
  writeStudentEdits([event("event-lea", "Dentiste")])
  const app = await openApp()
  await app.signIn(lea)
  await settle()
  app.joining.answer("add")
  await settle()
  expect(app.joining.getState().step).toBe("done")
  app.joining.leave()
  await sync(app)
  writeStudentEdits([event("event-late", "Oral")])
  expect(titlesOf(lea)).toEqual(["Dentiste"])
  return app
}

async function openPhoneOfLeaEnded(): Promise<AppUnderTest> {
  const app = await openPhoneOfLea()
  servers.endSession((await app.session.read())!.refreshToken)
  // Until then, the access token still works.
  await jest.advanceTimersByTimeAsync(600_000)
  await sync(app)
  expect(app.session.getState().status).toBe("ended")
  return app
}

/** What must be true at any moment, whoever is signed in. */
async function checkNothingMixed(how: Answer) {
  expect(servers.requests.filter(({ error }) => error !== null)).toEqual([])
  // Tom asked for them, or never had them.
  const ofTom = titlesOf(tom)
  expect(ofTom).toEqual(how === "add" && ofTom.length > 0 ? BOTH : [])
  expect([["Dentiste"], BOTH]).toContainEqual(titlesOf(lea))
  if (how !== "doNotAdd") expect(await titlesHere()).toEqual(BOTH)
}

/** The app goes on after the kill, or after an end without any. */
async function checkEnd({ session, account }: AppUnderTest, how: Answer) {
  const { identity } = readDisk(database)
  const state = session.getState()
  // Also when the kill came before the phone knew who signed in: Léa is asked to sign in
  // again, and never has his session.
  if (state.status === "ended" || isCancelled(how)) {
    expect(state).toMatchObject({
      status: "ended",
      identity: { method: lea.identity.method },
    })
    expect(account.client.getState().status).toBe("sessionEnded")
    expect(await titlesHere()).toEqual(BOTH)
    expect(titlesOf(tom)).toEqual([])
    return
  }
  expect(state).toMatchObject({
    status: "signedIn",
    identity: { method: tom.identity.method },
  })
  expect(identity).not.toContain(tom.identity.person)
  expect(account.client.getState().status).toBe("upToDate")
  const expected = how === "add" ? BOTH : []
  expect(await titlesHere()).toEqual(expected)
  expect(titlesOf(tom)).toEqual(expected)
}

describe.each([
  ["is still signed in", openPhoneOfLea],
  ["has a session that ended", openPhoneOfLeaEnded],
])(
  "Tom signs in on the phone of Léa, who %s, and the app is killed",
  (_name, openPhone) => {
    it.each<Answer>(["add", "doNotAdd", "cancel", "cancelWhileReading"])(
      "at any moment, with the answer %s",
      async (how) => {
        const ends = new Set<string>()
        for (let at = 1, isKilled = true; isKilled; at += 1) {
          reset()
          const app = await openPhone()
          const before = readTables()
          begin(at)
          await app.signIn(tom)
          if (how !== "cancelWhileReading") {
            await settle()
            if (!killed)
              expect(app.joining.getState()).toMatchObject({
                step: "ask",
                sheet: { isFromOtherAccount: true },
              })
          }
          if (!killed) answer(app, how)
          await settle()
          await checkNothingMixed(how)
          isKilled = killed !== null

          const next = await restart(app)
          await sync(next)
          await checkNothingMixed(how)
          const { step } = next.joining.getState()
          ends.add(`${next.session.getState().status} ${step}`)
          if (step === "ask") {
            // The question waits for its answer, and an earlier one is not used.
            answer(next, how)
            await settle()
            await sync(next)
          }
          await checkNothingMixed(how)
          await checkEnd(next, how)
          if (isCancelled(how)) expect(readTables()).toEqual(before)
          next.stop()
        }
        // The kills did reach each of these moments.
        expect([...ends].sort()).toEqual(
          isCancelled(how)
            ? ["ended idle", "signedIn ask"]
            : ["ended idle", "signedIn ask", "signedIn idle"],
        )
      },
    )
  },
)

describe("Tom signs in on the phone of Léa", () => {
  const syncsOf = ({ identity }: Student) =>
    servers.requests.filter(
      ({ person, route }) =>
        person === identity.person && route === "POST /v1/sync",
    )

  it("syncs nothing while his joining fails, then goes on by itself", async () => {
    const app = await openPhoneOfLeaEnded()
    onRequest = (path) => {
      if (path === "/v1/account") throw new TypeError("Network request failed")
      return undefined
    }
    await app.signIn(tom)
    await settle()
    expect(app.joining.getState()).toMatchObject({
      step: "failed",
      reason: "unavailable",
    })
    // The sheet is still there, and [Try again] needs the session.
    await sync(app)
    expect(app.account.client.getState().status).toBe("joining")
    expect(syncsOf(tom)).toEqual([])

    const next = await restart(app)
    expect(next.joining.getState()).toMatchObject({ step: "failed" })
    await sync(next)
    expect(syncsOf(tom)).toEqual([])

    onRequest = () => undefined
    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await settle()
    expect(next.joining.getState().step).toBe("ask")
    await checkNothingMixed("add")
    next.stop()
  })

  it("tells the values that differ after her session ended, and nothing to Léa", async () => {
    const app = await openPhoneOfLeaEnded()
    fillAccount(tom, [
      event("event-lea", "Dentiste de Tom"),
      event("event-late", "Oral"),
    ])
    await app.signIn(tom)
    await settle()
    expect(app.joining.getState()).toMatchObject({
      step: "done",
      isSilent: false,
      result: { differences: [{ record: "event-lea" }] },
    })
    app.stop()

    reset()
    const own = await openPhoneOfLeaEnded()
    await own.signIn(lea)
    await settle()
    expect(own.joining.getState()).toMatchObject({
      step: "done",
      isSilent: true,
    })
    own.stop()
  })

  it("does not lend his token to a sync that had left for Léa", async () => {
    const app = await openPhoneOfLea()
    let answer = () => {}
    const isRefused = new Promise<Response>((resolve) => {
      answer = () => resolve(toResponse(401, null))
    })
    onRequest = (path) => (path === "/v1/sync" ? isRefused : undefined)
    const ran = app.account.client.syncNow()
    await settle()
    await app.signIn(tom)
    onRequest = () => undefined
    answer()
    await settle()
    await ran
    expect(app.joining.getState().step).toBe("ask")
    expect(syncsOf(tom)).toEqual([])
    app.stop()
  })
})

/** This student has an account with these events, from another device. */
function fillAccount(
  { identity: { person } }: Student,
  events: readonly ReturnType<typeof event>[],
) {
  servers.model.startAccount(person, { person })
  const found = servers.model.readAccount(person)
  const account = "answer" in found ? found.answer.account!.id : ""
  const { epoch } = servers.model.getCourse(person)!
  for (let from = 0; from < events.length; from += 20)
    servers.model.sync(person, {
      account,
      epoch,
      position: servers.model.getCourse(person)!.position,
      sentAt: new Date().toISOString(),
      format: 1,
      changes: events
        .slice(from, from + 20)
        .map(({ kind, record, fields }) => ({
          id: `change-${record}`,
          at: null,
          seen: 0,
          kind,
          record,
          set: fields,
        })),
    } as SyncRequest)
}

function fillAccountOfTom(count: number) {
  fillAccount(
    tom,
    Array.from({ length: count }, (_, n) => event(`tom-${n}`, "Judo")),
  )
  expect(titlesOf(tom)).toHaveLength(count)
}

describe("The first joining of a phone, killed", () => {
  it("at any moment, with data and no account yet", async () => {
    for (let at = 1, isKilled = true; isKilled; at += 1) {
      reset()
      writeStudentEdits([event("event-1", "Dentiste")])
      const app = await openApp()
      begin(at)
      await app.signIn(tom)
      await settle()
      if (!killed) app.joining.answer("add")
      await settle()
      isKilled = killed !== null

      const next = await restart(app)
      if (next.joining.getState().step === "ask") next.joining.answer("add")
      await settle()
      await sync(next)
      expect(await titlesHere()).toEqual(["Dentiste"])
      const isIn = next.session.getState().status === "signedIn"
      expect(titlesOf(tom)).toEqual(isIn ? ["Dentiste"] : [])
      expect(readDisk(database).identity ?? "").not.toContain("person")
      next.stop()
    }
  })

  it("at any moment, empty, with an account of several pages", async () => {
    const counts = new Set<number>()
    for (let at = 1, isKilled = true; isKilled; at += 1) {
      reset()
      fillAccountOfTom(120)
      const app = await openApp()
      begin(at)
      await app.signIn(tom)
      await settle()
      isKilled = killed !== null

      const next = await restart(app)
      const { status } = next.session.getState()
      // All of it, without a question, or nobody is signed in.
      const here = (await titlesHere()).length
      expect(here).toBe(status === "signedIn" ? 120 : 0)
      counts.add(here)
      await sync(next)
      expect(titlesOf(tom)).toHaveLength(120)
      expect(readDisk(database).identity ?? "").not.toContain("person")
      next.stop()
    }
    expect([...counts]).toEqual([0, 120])
  })
})

// Case 9 of docs/projects/cloud-sync/edge-cases.md, when both sides hold data.
describe("A phone with data joins an account with data, killed at any moment", () => {
  const HERE = ["Dentiste", "Oral"]

  it.each(["add", "doNotAdd"] as const)(
    "has changed nothing, or has joined whole, with the answer %s",
    async (choice) => {
      const ends = new Set<string>()
      for (let at = 1, isKilled = true; isKilled; at += 1) {
        reset()
        // More than one page of 50 comes down.
        fillAccountOfTom(60)
        const JUDOS = titlesOf(tom)
        const all = [...JUDOS, ...HERE].sort()
        writeStudentEdits(HERE.map((title) => event(`here-${title}`, title)))
        const app = await openApp()
        begin(at)
        await app.signIn(tom)
        await settle()
        if (!killed) {
          expect(app.joining.getState().step).toBe("ask")
          app.joining.answer(choice)
        }
        await settle()
        isKilled = killed !== null

        const next = await restart(app)
        // Nothing half joined: what was here, or what the answer asks for.
        const joined = choice === "add" ? all : JUDOS
        const { status } = next.session.getState()
        const { step } = next.joining.getState()
        ends.add(`${status} ${step}`)
        const isWaiting = status !== "signedIn" || step === "ask"
        expect(await titlesHere()).toEqual(isWaiting ? HERE : joined)
        if (isWaiting) expect(titlesOf(tom)).toEqual(JUDOS)

        if (status !== "signedIn") await next.signIn(tom)
        await settle()
        if (next.joining.getState().step === "ask") next.joining.answer(choice)
        await settle()
        await sync(next)
        expect(await titlesHere()).toEqual(joined)
        expect(titlesOf(tom)).toEqual(joined)
        if (choice === "doNotAdd") {
          const { revision } = await next.account.client.prepareSignOut()
          await next.account.client.putBack(revision)
          expect(await titlesHere()).toEqual(HERE)
          expect(titlesOf(tom)).toEqual(JUDOS)
        }
        next.stop()
      }
      // The kills did reach each of these moments.
      expect([...ends].sort()).toEqual([
        "signedIn ask",
        "signedIn idle",
        "signedOut idle",
      ])
    },
    // 25 kills, each with two starts of the app: 7 s alone, up to 30 s on a busy machine.
    90_000,
  )
})

it("says that the account was deleted elsewhere until the student closes it, killed at any moment", async () => {
  for (let at = 1, isKilled = true; isKilled; at += 1) {
    reset()
    const app = await openPhoneOfLea()
    servers.deleteAccount(lea)
    begin(at)
    await sync(app)
    isKilled = killed !== null

    const next = await restart(app)
    await sync(next)
    expect(next.account.client.getState().status).toBe("accountDeleted")
    const last = await restart(next)
    expect(last.account.client.getState().status).toBe("accountDeleted")
    expect(last.session.getState().status).toBe("signedOut")
    expect(await titlesHere()).toEqual(BOTH)

    await last.account.client.closeAccountDeleted()
    const closed = await restart(last)
    expect(closed.account.client.getState().status).toBe("signedOut")
    expect(await titlesHere()).toEqual(BOTH)
    closed.stop()
  }
})

describe("[Cancel], at each moment until the sheet says how it ended", () => {
  const READS = ["GET /v1/account", "POST /v1/account/calendar-matches"]

  it.each([
    ["an empty phone and an account with data", 0, 120],
    ["a phone with data and an empty account", 3, 0],
    ["data on both sides", 3, 120],
  ])("changes nothing, or shows the end: %s", async (_n, here, there) => {
    const seen = new Set<string>()
    for (let at = 1, isTouched = true; isTouched; at += 1) {
      reset()
      if (there > 0) fillAccountOfTom(there)
      for (let n = 0; n < here; n += 1)
        writeStudentEdits([event(`here-${n}`, "Oral")])
      const app = await openApp()
      const before = readDisk(database)
      servers.requests.length = 0
      const { session, tokens } = tom.open()
      await app.session.save(session, tom.identity, tokens)

      begin(at)
      let isCancelled: boolean | null = null
      touch = () => {
        // The screen reads a finger between two tasks, never in the middle of a write.
        setTimeout(() => (isCancelled = app.joining.cancel()))
      }
      const answered = jest.mocked(globalThis.fetch).getMockImplementation()!
      jest.mocked(globalThis.fetch).mockImplementation(async (...asked) => {
        const answer = await answered(...asked)
        await new Promise((resolve) => setTimeout(resolve, 50))
        return answer
      })
      app.joining.begin(tom.identity)
      await settle()
      isTouched = isCancelled !== null

      if (isCancelled === false) {
        expect(app.joining.getState()).toMatchObject({
          step: "done",
          isSilent: false,
        })
        expect(await titlesHere()).toHaveLength(there)
        expect(app.session.getState().status).toBe("signedIn")
        seen.add("end")
      } else if (isCancelled) {
        expect(app.joining.getState().step).toBe("idle")
        expect(app.session.getState().status).toBe("signedOut")
        expect(readDisk(database)).toEqual({ ...before, secrets: [] })
        expect(servers.isOpen(session.refreshToken)).toBe(false)
        for (const { route, body } of servers.requests)
          if (!READS.includes(route))
            expect(body).toMatchObject({ changes: [] })
        seen.add("cancelled")
      }
      jest.mocked(globalThis.fetch).mockImplementation(answered)
      app.stop()
    }
    expect(seen).toContain("cancelled")
    if (here === 0) expect(seen).toContain("end")
  })
})

/** Something that a test lets go when it wants. */
function createHold() {
  let release = () => {}
  let refuse = () => {}
  const held = new Promise<void>((resolve, reject) => {
    release = resolve
    refuse = () => reject(new Error("Secure storage: write refused"))
  })
  held.catch(() => undefined)
  return { held, release, refuse }
}

/** The requests to these addresses have no answer before the release. */
function holdAnswers(end: string) {
  const { held, release } = createHold()
  onRequest = async (path) => {
    if (path.endsWith(end)) await held
    return undefined
  }
  return release
}

/** The next session is not in secure storage before the release. */
function holdSession() {
  const { held, ...hold } = createHold()
  const write = secureStoreMock.setItemAsync.getMockImplementation()!
  secureStoreMock.setItemAsync.mockImplementationOnce(async (...given) => {
    await held
    await write(...given)
  })
  return hold
}

/** The write that ends a joining is done, and the app does not know it yet. */
function holdJoined() {
  const { held, release } = createHold()
  const apply = jest.mocked(syncStorage.apply)
  const write = apply.getMockImplementation()!
  apply.mockImplementation(async (...given) => {
    const result = await write(...given)
    if (!given[0].some((one) => one.do === "remember")) return result
    apply.mockImplementation(write)
    await held
    return result
  })
  return release
}

const JUDO = ["Judo", "Judo"]

describe("Somebody signs in while the phone works for the student before", () => {
  /** What Léa's phone must be, after a joining of Tom that was too late. */
  async function checkNothingOfTom(app: AppUnderTest) {
    const state = app.joining.getState()
    // She has no account yet, and the phone is as empty as it was.
    if (state.step === "ask") {
      expect(state.sheet).toMatchObject({
        account: "notStarted",
        onDevice: { personalEvents: 0 },
      })
      expect(state.identity).toEqual(lea.identity)
      app.joining.answer("add")
      await settle()
    }
    expect(app.session.getState()).toMatchObject({
      identity: { method: lea.identity.method, person: "" },
    })
    expect(app.joining.getState().step).toBe("done")
    expect(await titlesHere()).toEqual([])
    expect(titlesOf(lea)).toEqual([])
    expect(titlesOf(tom)).toEqual(JUDO)
  }

  it("takes nothing of a download that ends after the sign-in", async () => {
    fillAccountOfTom(2)
    const app = await openApp()
    const release = holdAnswers("/v1/sync")
    await app.signIn(tom)
    await settle()
    expect(app.joining.getState().step).toBe("reading")

    onRequest = () => undefined
    await app.signIn(lea)
    release()
    await settle()
    await checkNothingOfTom(app)
    app.stop()
  })

  it("does not wait for an answer about the student before", async () => {
    fillAccountOfTom(2)
    const app = await openApp()
    holdAnswers("/v1/sync")
    await app.signIn(tom)
    await settle()
    onRequest = () => undefined
    await app.signIn(lea)
    await settle()
    await checkNothingOfTom(app)
    app.stop()
  })

  it("takes nothing of a download that ends during the sign-in", async () => {
    fillAccountOfTom(2)
    const app = await openApp()
    const answer = holdAnswers("/v1/sync")
    await app.signIn(tom)
    await settle()

    onRequest = () => undefined
    const session = holdSession()
    const signedIn = app.signIn(lea)
    answer()
    await settle()
    expect(await titlesHere()).toEqual([])
    session.release()
    await signedIn
    await settle()
    await checkNothingOfTom(app)
    app.stop()
  })

  it("goes on with the download when the sign-in cannot be kept", async () => {
    fillAccountOfTom(2)
    const app = await openApp()
    const answer = holdAnswers("/v1/sync")
    await app.signIn(tom)
    await settle()

    onRequest = () => undefined
    const session = holdSession()
    const { session: opened, tokens } = lea.open()
    const saved = app.session.save(opened, lea.identity, tokens)
    answer()
    await settle()
    session.refuse()
    expect(await saved).toBe(false)
    await settle()
    expect(app.joining.getState().step).toBe("done")
    expect(await titlesHere()).toEqual(JUDO)
    expect(app.session.getState()).toMatchObject({
      status: "signedIn",
      identity: { method: tom.identity.method, person: "" },
    })
    await sync(app)
    expect(app.account.client.getState().status).toBe("upToDate")
    app.stop()
  })

  it.each(["before", "after"])(
    "asks about data that was already written, known %s the end of the sign-in",
    async (moment) => {
      fillAccountOfTom(2)
      const app = await openApp()
      const release = holdJoined()
      await app.signIn(tom)
      await settle()
      expect(await titlesHere()).toEqual(JUDO)

      const session = holdSession()
      const signedIn = app.signIn(lea)
      if (moment === "before") release()
      await settle()
      expect(app.session.getState()).toMatchObject({
        status: "signedIn",
        identity: { method: tom.identity.method },
      })
      session.release()
      await signedIn
      await settle()
      release()
      await settle()
      expect(app.joining.getState()).toMatchObject({
        step: "ask",
        sheet: { isFromOtherAccount: true },
      })
      expect(titlesOf(lea)).toEqual([])
      app.joining.answer("doNotAdd")
      await settle()
      await checkNothingOfTom(app)
      app.stop()
    },
  )

  it("never gives the name of one to the session of the other, killed between the two", async () => {
    fillAccountOfTom(2)
    const app = await openApp()
    const release = holdJoined()
    await app.signIn(tom)
    await settle()
    const session = holdSession()
    void app.signIn(lea)
    release()
    await settle()
    // The secure storage has her session, and the kill comes before her name.
    begin(1)
    session.release()
    await settle()
    expect(killed!.secrets.flat().join()).toContain("refresh-lea")
    expect(killed!.identity).toContain(tom.identity.method)

    const next = await restart(app)
    // He had not joined yet: his sign-in leaves as if it never came.
    expect(next.session.getState()).toEqual({ status: "signedOut" })
    expect(await next.session.read()).toBeNull()
    expect(next.account.client.getState().status).toBe("sessionEnded")
    next.stop()
  })

  it("sends no edit of Léa with the session of Tom", async () => {
    const app = await openPhoneOfLea()
    servers.requests.length = 0
    const session = holdSession()
    const signedIn = app.signIn(tom)
    const ran = app.account.client.syncNow()
    await settle()
    session.release()
    await signedIn
    await settle()
    await ran
    await sync(app)
    const texts = JSON.stringify(servers.requests)
    expect(texts).not.toContain("Oral")
    expect(servers.requests.filter(({ error }) => error !== null)).toEqual([])
    await checkNothingMixed("add")
    app.stop()
  })

  it("syncs for Léa again when the session of Tom cannot be kept", async () => {
    const app = await openPhoneOfLea()
    const before = app.session.getState()
    const session = holdSession()
    const { session: opened, tokens } = tom.open()
    const saved = app.session.save(opened, tom.identity, tokens)
    const ran = app.account.client.syncNow()
    await settle()
    session.refuse()
    expect(await saved).toBe(false)
    await settle()
    await ran
    expect(app.session.getState()).toBe(before)
    await sync(app)
    expect(app.account.client.getState().status).toBe("upToDate")
    expect(titlesOf(lea)).toEqual(BOTH)
    expect(titlesOf(tom)).toEqual([])
    app.stop()
  })
})

describe("[Cancel] while another sign-in is being kept", () => {
  async function open(moment: "read" | "written") {
    fillAccountOfTom(2)
    const app = await openApp()
    const release =
      moment === "written" ? holdJoined() : holdAnswers("/v1/account")
    await app.signIn(tom)
    await settle()
    expect(await titlesHere()).toEqual(moment === "written" ? JUDO : [])
    const session = holdSession()
    const { session: opened, tokens } = lea.open()
    const saved = app.session.save(opened, lea.identity, tokens)
    await settle()

    expect(app.joining.cancel()).toBe(false)
    app.joining.leave()
    await settle()
    expect(app.joining.getState().step).toBe("reading")
    expect(app.session.getState()).toMatchObject({ identity: tom.identity })
    return { app, release, session, saved }
  }

  it.each(["before", "after"])(
    "says how the joining ended when the sign-in fails, %s the joining knows it",
    async (moment) => {
      const { app, release, session, saved } = await open("written")
      if (moment === "after") release()
      await settle()
      session.refuse()
      expect(await saved).toBe(false)
      release()
      await settle()
      expect(app.joining.getState().step).toBe("done")
      expect(await titlesHere()).toEqual(JUDO)
      expect(app.session.getState()).toMatchObject({
        status: "signedIn",
        identity: { method: tom.identity.method, person: "" },
      })
      app.stop()
    },
  )

  it("asks the next student about what was written", async () => {
    const { app, release, session, saved } = await open("written")
    session.release()
    expect(await saved).toBe(true)
    app.joining.begin(lea.identity)
    release()
    await settle()
    expect(app.joining.getState()).toMatchObject({
      step: "ask",
      identity: lea.identity,
      sheet: { isFromOtherAccount: true },
    })
    expect(titlesOf(lea)).toEqual([])
    app.stop()
  })

  it("cancels once the sign-in has failed", async () => {
    const { app, release, session, saved } = await open("read")
    session.refuse()
    expect(await saved).toBe(false)
    expect(app.joining.cancel()).toBe(true)
    release()
    await settle()
    expect(app.session.getState()).toEqual({ status: "signedOut" })
    expect(await titlesHere()).toEqual([])
    app.stop()
  })
})

describe("A phone that refuses to write a name", () => {
  it("sends the edit of Léa to her account, not to the one of Tom", async () => {
    const app = await openPhoneOfLea()
    const before = app.session.getState()
    mockRefuse = true
    const { session, tokens } = tom.open()
    expect(await app.session.save(session, tom.identity, tokens)).toBe(false)
    expect(app.session.getState()).toBe(before)
    await sync(app)
    expect(titlesOf(lea)).toEqual(BOTH)
    expect(titlesOf(tom)).toEqual([])
    expect(servers.requests.filter(({ error }) => error !== null)).toEqual([])

    const next = await restart(app)
    expect(next.session.getState()).toEqual(before)
    await sync(next)
    expect(next.account.client.getState().status).toBe("upToDate")
    next.stop()
  })

  it("has joined once the data is there, now and at the next start", async () => {
    fillAccountOfTom(2)
    const app = await openApp()
    const release = holdJoined()
    await app.signIn(tom)
    await settle()
    mockRefuse = true
    release()
    await settle()
    expect(mockRefuse).toBe(false)
    expect(app.joining.getState().step).toBe("done")
    const joined = {
      status: "signedIn",
      identity: { ...tom.identity, person: "" },
    }
    expect(app.session.getState()).toEqual(joined)
    app.joining.leave()
    await settle()
    expect(app.session.getState()).toEqual(joined)
    expect(readDisk(database).identity).toContain("person")

    const next = await restart(app)
    expect(next.session.getState()).toEqual(joined)
    expect(next.joining.getState().step).toBe("idle")
    expect(readDisk(database).identity).not.toContain("person")
    expect(await titlesHere()).toEqual(JUDO)
    next.stop()
  })
})

describe("A joining that was written, and cut before the app could know it", () => {
  it("asks nothing at the next start, without network, killed at any moment", async () => {
    const ends = new Set<string>()
    for (let at = 1, isKilled = true; isKilled; at += 1) {
      reset()
      onRequest = () => undefined
      fillAccountOfTom(2)
      const app = await openApp()
      begin(at)
      await app.signIn(tom)
      await settle()
      isKilled = killed !== null

      onRequest = () => {
        throw new TypeError("Network request failed")
      }
      const next = await restart(app)
      next.joining.leave()
      await settle()
      const { status } = next.session.getState()
      const sync = next.account.client.getState().status
      const { length } = await titlesHere()
      ends.add(`${status} ${sync} ${length}`)
      expect(readDisk(database).identity ?? "").not.toContain("person")
      next.stop()
      // Without network, its last request can still be repeated in the next round.
      await settle()
    }
    expect([...ends].sort()).toEqual([
      "signedIn paused 2",
      "signedOut signedOut 0",
    ])
  })
})

it("starts no joining after a [Cancel] that came before its token", async () => {
  const app = await openPhoneOfLea()
  const code = "ACCOUNT_NOT_STARTED"
  const status = ERROR_STATUS[code]
  onRequest = (path) =>
    path === "/v1/sync"
      ? toResponse(status, { statusCode: status, code, message: "" })
      : undefined
  await sync(app)
  expect(app.account.client.getState().status).toBe("notStarted")

  await jest.advanceTimersByTimeAsync(600_000)
  servers.requests.length = 0
  const release = holdAnswers("/token")
  const state = app.session.getState()
  app.joining.begin(state.status === "signedIn" ? state.identity : null)
  await settle()
  expect(app.joining.cancel()).toBe(true)
  release()
  await settle()
  expect(app.joining.getState().step).toBe("idle")
  expect(app.account.client.getState().status).toBe("notStarted")
  expect(servers.requests.map(({ route }) => route)).not.toContain(
    "GET /v1/account",
  )
  app.stop()
})
