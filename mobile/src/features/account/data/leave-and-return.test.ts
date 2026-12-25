/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { type StudentEdit, syncStorage, writeStudentEdits } from "@/db"
import type { AppUnderTest } from "@/test-support/account-phone"
import {
  type AccountServers,
  createAccountServers,
  type Student,
} from "@/test-support/account-servers"
import { migrateAppDatabase } from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  answerSheet,
  createFilledPhone,
  createPhone,
  event,
  joinWith,
  ofKind,
  openSheet,
  readAccountOf,
  readPhone,
  readQuestion,
  settle,
  sync,
  task,
} from "@/test-support/phones"

import { createDeletion, createSignOut, type SignOutChoice } from "./leaving"
import { createServerCalls } from "./leaving/server-calls"

// Students who leave an account and come back, on several whole phones: their sessions,
// engines, databases and calls are the real ones, the servers are in memory.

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
let isOffline = false

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  // The app logs each request in development.
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  goOnline()
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  tom = servers.createStudent("tom", IDENTITIES.email)
  jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (isOffline) throw new TypeError("Network request failed")
    return servers.serve(String(input), init)
  })
})
afterEach(() => jest.useRealTimers())

function goOffline(): void {
  isOffline = true
  onlineManager.setOnline(false)
}
function goOnline(): void {
  isOffline = false
  onlineManager.setOnline(true)
}

const newPhone = () => createPhone(database)
const filledPhone = (student: Student, ...edits: readonly StudentEdit[]) =>
  createFilledPhone(database, student, () => writeStudentEdits([...edits]))

const change = (record: string, fields: Record<string, string>) =>
  ({
    do: "change",
    kind: "personalEvent",
    record,
    fields,
  }) as const satisfies StudentEdit
const remove = (record: string) =>
  ({
    do: "delete",
    kind: "personalEvent",
    record,
  }) as const satisfies StudentEdit

/** The titles of the personal events, in order. */
const titles = (shown: Awaited<ReturnType<typeof readPhone>>) =>
  ofKind(shown, "personalEvent")
    .map(({ title }) => String(title))
    .sort()

/** The sheet of the sign-out, up to its warning or its end. */
async function leave({ account }: AppUnderTest, choice: SignOutChoice) {
  const signOut = createSignOut(account.client)
  signOut.choose(choice)
  await settle()
  return signOut
}

/** The sheet of the deletion, up to its answer. Then it is closed. */
async function deleteAccount({ account, session }: AppUnderTest) {
  const server = {
    ...createServerCalls(session),
    confirmWithApple: () => Promise.resolve({ status: "failed" as const }),
  }
  const { client } = account
  const deletion = createDeletion({ client, server, method: "google" })
  deletion.confirm()
  await settle()
  const end = deletion.getState()
  deletion.leave()
  await settle()
  return end
}

/** What [Resume syncing] does, with what the phone still knows of the student. */
async function resume(app: AppUnderTest) {
  const session = app.session.getState()
  if (session.status !== "signedIn") throw new Error("Nobody is signed in")
  app.joining.begin(session.identity)
  await settle()
  return readQuestion(app)
}

const statusOf = ({ account }: AppUnderTest) => account.client.getState().status

describe("signs out and keeps the data", () => {
  it("finds the edits made meanwhile in the account, and what was deleted here again", async () => {
    const phone = await filledPhone(
      lea,
      event("dentist", "Dentiste"),
      event("driving", "Permis", { hour: 10 }),
    )
    await phone.use(async (app) => {
      expect((await leave(app, "keep")).getState()).toEqual({ step: "done" })
      expect(app.session.getState().status).toBe("signedOut")
      expect(titles(await readPhone())).toEqual(["Dentiste", "Permis"])
      writeStudentEdits([
        change("dentist", { title: "Dentiste à 9 h" }),
        remove("driving"),
        event("judo", "Judo", { hour: 18 }),
      ])
      servers.requests.length = 0
      await sync(app)
      expect(servers.requests).toEqual([])
    })
    // Closed and opened again, months later as well.
    await phone.use(async (app) => {
      expect(titles(await readPhone())).toEqual(["Dentiste à 9 h", "Judo"])
      expect(await joinWith(app, lea)).toBe("upToDate")
      // A deletion made while signed out is not sent (D04): the item comes back.
      const all = ["Dentiste à 9 h", "Judo", "Permis"]
      expect(titles(await readPhone())).toEqual(all)
      expect(titles(readAccountOf(servers, lea))).toEqual(all)
    })
  })

  it("asks the next student, and gives nothing of theirs to the first account", async () => {
    const phone = await filledPhone(lea, event("dentist", "Dentiste"))
    const ofLea = readAccountOf(servers, lea)
    await phone.use(async (app) => {
      await leave(app, "keep")
      writeStudentEdits([event("judo", "Judo", { hour: 18 })])
      expect(await openSheet(app, tom)).toMatchObject({
        isFromOtherAccount: true,
        onDevice: { personalEvents: 2 },
      })
      await answerSheet(app, "add")
      expect(await sync(app)).toBe("upToDate")
      expect(titles(readAccountOf(servers, tom))).toEqual(["Dentiste", "Judo"])
      expect(readAccountOf(servers, lea)).toEqual(ofLea)
    })
  })
})

it("asks again after the copy set aside was put back", async () => {
  await filledPhone(lea, event("driving", "Permis"))
  await newPhone().use(async (app) => {
    writeStudentEdits([event("dentist", "Dentiste", { hour: 10 })])
    expect(await openSheet(app, lea)).not.toBeNull()
    await answerSheet(app, "doNotAdd")
    expect(titles(await readPhone())).toEqual(["Permis"])

    expect((await leave(app, "putBack")).getState()).toEqual({ step: "done" })
    expect(app.session.getState().status).toBe("signedOut")
    expect(titles(await readPhone())).toEqual(["Dentiste"])

    // The phone counts as never signed in.
    expect(await openSheet(app, lea)).toMatchObject({
      account: "full",
      isFromOtherAccount: false,
      added: { personalEvents: 1 },
    })
    await answerSheet(app, "add")
    expect(titles(await readPhone())).toEqual(["Dentiste", "Permis"])
    expect(titles(readAccountOf(servers, lea))).toEqual(["Dentiste", "Permis"])
  })
})

describe("a text thrown away by a deletion", () => {
  const NOTES = "Apporter la radio"

  /**
   * Two phones that both offer the notes of an event: one typed them, the other one
   * deleted the event before it had read them.
   */
  async function throwTextAway() {
    const typing = await filledPhone(lea, event("dentist", "Dentiste"))
    const deleting = newPhone()
    await deleting.use((app) => joinWith(app, lea))
    await typing.use(async (app) => {
      writeStudentEdits([
        change("dentist", { description: NOTES }),
        task("card", "Prendre la carte", "dentist"),
      ])
      expect(await sync(app)).toBe("upToDate")
    })
    goOffline()
    await deleting.use(async (app) => {
      writeStudentEdits([remove("dentist")])
      goOnline()
      expect(await sync(app)).toBe("upToDate")
    })
    await typing.use((app) => sync(app))
    expect(readAccountOf(servers, lea)).toEqual({})
    return { typing, deleting }
  }
  const offers = ({ account }: AppUnderTest) => account.client.listOffers()
  const DENTIST = { kind: "personalEvent", record: "dentist" }

  it("is one item when it is restored offline on two phones", async () => {
    const { typing, deleting } = await throwTextAway()
    const third = newPhone()
    await third.use((app) => joinWith(app, lea))
    goOffline()
    for (const phone of [typing, deleting])
      await phone.use(async (app) => {
        expect(await offers(app)).toEqual([
          expect.objectContaining({ ...DENTIST, name: "Dentiste" }),
        ])
        await app.account.client.restoreOffer(DENTIST)
        expect(await sync(app)).toBe("offline")
        expect(ofKind(await readPhone(), "personalEvent")).toHaveLength(1)
      })
    goOnline()
    // Each phone sends its own when the network is back.
    for (const phone of [typing, deleting, third, typing])
      await phone.use(async (app) => {
        expect(await sync(app)).toBe("upToDate")
        expect(await offers(app)).toEqual([])
      })
    const inAccount = readAccountOf(servers, lea)
    expect(ofKind(inAccount, "personalEvent")).toEqual([
      expect.objectContaining({ title: "Dentiste", description: NOTES }),
    ])
    expect(ofKind(inAccount, "task")).toEqual([
      expect.objectContaining({ text: "Prendre la carte" }),
    ])
    for (const phone of [typing, deleting, third])
      await phone.use(async () => {
        expect(await readPhone()).toEqual(inAccount)
      })
  })

  // Loss 11 of docs/projects/cloud-sync/decisions/D02-conflict-rules.md.
  it.each([
    ["stays when the same student joins again", "lea", "add", true],
    ["ends when somebody else answers [Add]", "tom", "add", false],
    ["ends when somebody else answers [Do not add]", "tom", "doNotAdd", false],
  ] as const)("%s", async (_name, who, choice, isKept) => {
    const { typing } = await throwTextAway()
    const next = who === "lea" ? lea : tom
    await typing.use(async (app) => {
      await leave(app, "keep")
      writeStudentEdits([event("judo", "Judo", { hour: 18 })])
      expect(await offers(app)).toHaveLength(1)
      servers.requests.length = 0
      const question = await openSheet(app, next)
      if (question) await answerSheet(app, choice)
      expect(question !== null || who === "lea").toBe(true)
      expect(await sync(app)).toBe("upToDate")
      expect(await offers(app)).toHaveLength(isKept ? 1 : 0)
      // Nothing of it enters an account before [Restore].
      expect(JSON.stringify(servers.requests)).not.toContain(NOTES)
      if (!isKept) return
      await app.account.client.restoreOffer(DENTIST)
      expect(await sync(app)).toBe("upToDate")
      expect(titles(readAccountOf(servers, next))).toEqual(["Dentiste", "Judo"])
    })
  })
})

describe("a second phone", () => {
  it("offline while the account is deleted, says so when it is back, and keeps its data", async () => {
    const first = await filledPhone(lea, event("dentist", "Dentiste"))
    const second = newPhone()
    await second.use(async (app) => {
      expect(await joinWith(app, lea)).toBe("upToDate")
      goOffline()
      writeStudentEdits([event("judo", "Judo", { hour: 18 })])
      expect(await sync(app)).toBe("offline")
    })
    goOnline()
    await first.use(async (app) => {
      expect(await deleteAccount(app)).toMatchObject({ step: "done" })
      expect(statusOf(app)).toBe("signedOut")
      expect(titles(await readPhone())).toEqual(["Dentiste"])
    })
    expect(servers.model.readAccount(lea.identity.person)).toMatchObject({
      answer: { account: null },
    })

    // Much later: its session is over too, and it cannot ask as the student any more.
    jest.setSystemTime(new Date("2027-02-01T09:00:00Z"))
    for (let start = 1; start <= 2; start += 1)
      await second.use(async (app) => {
        await sync(app)
        expect(app.account.client.getState()).toMatchObject({
          status: "accountDeleted",
          isDataKept: true,
        })
        expect(app.session.getState().status).toBe("signedOut")
        expect(titles(await readPhone())).toEqual(["Dentiste", "Judo"])
      })
    await second.use(async (app) => {
      await app.account.client.closeAccountDeleted()
      expect(statusOf(app)).toBe("signedOut")
      // What waited is still there, for the next account.
      expect(await openSheet(app, tom)).toMatchObject({
        onDevice: { personalEvents: 2 },
      })
      await answerSheet(app, "add")
      expect(titles(readAccountOf(servers, tom))).toEqual(["Dentiste", "Judo"])
    })
  })

  it("signed out by the first one keeps its edits, and sends them after one sign-in", async () => {
    const first = await filledPhone(lea, event("dentist", "Dentiste"))
    const second = newPhone()
    await second.use((app) => joinWith(app, lea))
    await first.use(async (app) => {
      const answer = await createServerCalls(app.session).signOutOthers()
      expect(answer).toMatchObject({ status: "ok" })
      expect(await sync(app)).toBe("upToDate")
    })
    jest.setSystemTime(new Date("2026-12-24T12:00:00Z"))
    await second.use(async (app) => {
      writeStudentEdits([event("judo", "Judo", { hour: 18 })])
      expect(await sync(app)).toBe("sessionEnded")
      expect(titles(await readPhone())).toEqual(["Dentiste", "Judo"])
      expect(titles(readAccountOf(servers, lea))).toEqual(["Dentiste"])
      expect(await openSheet(app, lea)).toBeNull()
      expect(await sync(app)).toBe("upToDate")
      expect(titles(readAccountOf(servers, lea))).toEqual(["Dentiste", "Judo"])
    })
    // The first one was never signed out.
    jest.setSystemTime(new Date("2026-12-24T15:00:00Z"))
    await first.use(async (app) => {
      expect(await sync(app)).toBe("upToDate")
      expect(titles(await readPhone())).toEqual(["Dentiste", "Judo"])
    })
  })
})

describe("the server was restored to a day before the account", () => {
  /** Two phones of one account that the server no longer knows. */
  async function restoreServer() {
    servers.model.backUp()
    const first = await filledPhone(
      lea,
      event("dentist", "Dentiste"),
      task("card", "Prendre la carte", "dentist"),
    )
    const second = newPhone()
    await second.use((app) => joinWith(app, lea))
    servers.model.restore(0)
    return { first, second }
  }

  it("loses nothing on either side when another phone started the account again", async () => {
    const { first, second } = await restoreServer()
    await second.use(async (app) => {
      writeStudentEdits([event("driving", "Permis", { hour: 10 })])
      expect(await sync(app)).toBe("notStarted")
      expect(await resume(app)).toMatchObject({ account: "notStarted" })
      await answerSheet(app, "add")
      expect(await sync(app)).toBe("upToDate")
    })
    await first.use(async (app) => {
      writeStudentEdits([event("judo", "Judo", { hour: 18 })])
      expect(await sync(app)).toBe("notStarted")
      expect(titles(await readPhone())).toEqual(["Dentiste", "Judo"])
      const question = await resume(app)
      expect(question).toMatchObject({
        account: "full",
        isFromOtherAccount: false,
        added: { personalEvents: 1 },
      })
      await answerSheet(app, "add")
      expect(await sync(app)).toBe("upToDate")
      const all = ["Dentiste", "Judo", "Permis"]
      expect(titles(await readPhone())).toEqual(all)
      expect(titles(readAccountOf(servers, lea))).toEqual(all)
      expect(ofKind(await readPhone(), "task")).toHaveLength(1)
    })
  })

  it("removes nothing with [Cancel], which signs out", async () => {
    const { first } = await restoreServer()
    await first.use(async (app) => {
      const before = await readPhone()
      expect(await sync(app)).toBe("notStarted")
      expect(await resume(app)).not.toBeNull()
      expect(app.joining.cancel()).toBe(true)
      await settle()
      expect(await readPhone()).toEqual(before)
      expect(app.session.getState().status).toBe("signedOut")
      expect(statusOf(app)).toBe("signedOut")
      expect(readAccountOf(servers, lea)).toEqual({})
      // The next sign-in still counts every item: none is in an account.
      expect(await openSheet(app, lea)).toMatchObject({
        onDevice: { personalEvents: 1, tasks: 1 },
      })
      await answerSheet(app, "add")
      expect(readAccountOf(servers, lea)).toEqual(before)
    })
  })

  it("puts back what was set aside on that date, and not an older copy", async () => {
    servers.model.backUp()
    await filledPhone(lea, event("dentist", "Dentiste"))
    await newPhone().use(async (app) => {
      writeStudentEdits([event("old", "Ancien", { hour: 6 })])
      expect(await openSheet(app, lea)).not.toBeNull()
      await answerSheet(app, "doNotAdd")
      const readCopy = async () => (await syncStorage.read([])).setAside
      const older = await readCopy()
      expect(older).not.toBeNull()

      servers.model.restore(0)
      jest.setSystemTime(new Date("2026-12-26T09:00:00Z"))
      expect(await sync(app)).toBe("notStarted")
      expect(await resume(app)).toMatchObject({ replaces: older })
      await answerSheet(app, "doNotAdd")
      expect(await readPhone()).toEqual({})
      expect((await readCopy())?.savedAt).toMatch(/^2026-12-26/u)

      expect((await leave(app, "putBack")).getState()).toEqual({ step: "done" })
      expect(titles(await readPhone())).toEqual(["Dentiste"])
      expect(readAccountOf(servers, lea)).toEqual({})
    })
  })

  it("counts every item after the session ended too, never zero", async () => {
    const { first } = await restoreServer()
    await first.use(async (app) => {
      expect(await sync(app)).toBe("notStarted")
      servers.endSessionsOf(lea)
      jest.setSystemTime(new Date("2026-12-24T12:00:00Z"))
      app.account.client.syncNow()
      await settle()
      await app.account.client.sessionEnded()
      expect(statusOf(app)).toBe("sessionEnded")
      const signOut = await leave(app, "remove")
      expect(signOut.getState()).toMatchObject({
        step: "warn",
        list: { count: 2, waiting: [{}, {}] },
      })
      expect(titles(await readPhone())).toEqual(["Dentiste"])
      expect(await openSheet(app, lea)).toMatchObject({
        account: "notStarted",
        onDevice: { personalEvents: 1, tasks: 1 },
      })
    })
  })

  // Another device of the student started an account since the restore, and deleted it.
  // Our server knows nothing of the one of this phone: it was erased, not deleted.
  it("keeps the data and the waiting edits when the login was closed since", async () => {
    servers.model.backUp()
    const phone = await filledPhone(lea, event("dentist", "Dentiste"))
    const { person } = lea.identity
    const readWaiting = async () => (await syncStorage.read([])).queue
    let waiting: Awaited<ReturnType<typeof readWaiting>> = []
    await phone.use(async (app) => {
      expect(await sync(app)).toBe("upToDate")
      servers.model.restore(0)
      servers.model.startAccount(person, { person })
      servers.deleteAccount(lea)
      writeStudentEdits([event("judo", "Judo", { hour: 18 })])
      expect(await sync(app)).toBe("notStarted")
      expect(servers.requests.at(-1)).toMatchObject({
        route: "POST /v1/sync",
        error: "ACCOUNT_NOT_STARTED",
      })
      expect(await deleteAccount(app)).toEqual({
        step: "confirm",
        problem: "notStarted",
      })
      expect(titles(await readPhone())).toEqual(["Dentiste", "Judo"])
      waiting = await readWaiting()
      expect(waiting).toMatchObject([{ record: "judo", action: "create" }])
    })
    // Its session is over since, and the public route says "not closed".
    jest.setSystemTime(new Date("2026-12-26T09:00:00Z"))
    const asked = jest.mocked(globalThis.fetch)
    for (let start = 1; start <= 2; start += 1) {
      asked.mockClear()
      await phone.use(async (app) => {
        await sync(app)
        expect(statusOf(app)).toBe("sessionEnded")
        expect(asked.mock.calls.map(([url]) => String(url))).toContainEqual(
          expect.stringContaining("/v1/closed-accounts/"),
        )
        expect(titles(await readPhone())).toEqual(["Dentiste", "Judo"])
        expect(await readWaiting()).toEqual(waiting)
      })
    }
  })
})

describe("the end of a joining that nobody has read", () => {
  const note = (text: string) =>
    ({
      do: "change",
      kind: "subject",
      record: "maths",
      fields: { rawTitle: "Maths", note: text },
    }) as const satisfies StudentEdit

  /**
   * The data of the phone went to the account of Tom after his sheet was closed. Its
   * end holds two notes: the one of Léa, still on the phone, and his own.
   */
  async function joinTomAfterLea(app: AppUnderTest) {
    writeStudentEdits([event("judo", "Judo", { hour: 18 })])
    expect(await openSheet(app, lea)).not.toBeNull()
    await answerSheet(app, "doNotAdd")
    await leave(app, "keep")
    expect(await openSheet(app, tom)).not.toBeNull()
    app.joining.answer("add")
    app.joining.leave()
    await settle()
    expect(app.joining.getState()).toMatchObject({
      step: "done",
      isAfterClose: true,
      result: {
        differences: [{ onDevice: "Note de Léa", inAccount: "Note de Tom" }],
      },
    })
  }

  it.each<[string, (app: AppUnderTest) => Promise<unknown>]>([
    ["signs out and keeps the data", (app) => leave(app, "keep")],
    [
      // The sheet also restarts the app.
      "signs out and removes the data",
      async ({ account: { client } }) => {
        const { revision } = await client.prepareSignOut()
        expect(await client.signOut("remove", revision)).toEqual({
          step: "done",
        })
      },
    ],
    ["puts the copy set aside back", (app) => leave(app, "putBack")],
    [
      "loses the session",
      async (app) => {
        jest.setSystemTime(new Date("2026-12-26T09:00:00Z"))
        servers.endSessionsOf(tom)
        expect(await sync(app)).toBe("sessionEnded")
      },
    ],
    [
      "deletes the account on another device",
      async (app) => {
        servers.deleteAccount(tom)
        expect(await sync(app)).toBe("accountDeleted")
      },
    ],
  ])("is gone once the student %s", async (_, end) => {
    await filledPhone(lea, note("Note de Léa"), event("dentist", "Dentiste"))
    await filledPhone(tom, note("Note de Tom"))
    await newPhone().use(async (app) => {
      await joinTomAfterLea(app)
      await end(app)
      expect(app.joining.getState()).toEqual({ step: "idle" })
    })
  })
})
