/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { type StudentEdit, syncStorage, writeStudentEdits } from "@/db"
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
  ofKind,
  openSheet,
  type Phone,
  readAccountOf,
  readPhone,
  readQuestion,
  settle,
  sync,
} from "@/test-support/phones"

import { hasOnlyOtherValues } from "./joining"
import { createSignOut } from "./leaving"

// An older copy is already set aside and a second one is never made (D04), so the sheet
// shows the values that no copy will hold. The session, the engine and the database of
// the phone are the real ones, and the servers are in memory.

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

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  // The app logs each request in development.
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  onlineManager.setOnline(true)
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  tom = servers.createStudent("tom", IDENTITIES.email)
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
})
afterEach(() => jest.useRealTimers())

/** The login of Léa was erased with her account: the next one is another person. */
function signUpAgain(): void {
  lea = servers.createStudent("lea again", IDENTITIES.google)
}

const note = (text: string) =>
  ({
    do: "change",
    kind: "subject",
    record: "maths",
    fields: { rawTitle: "Maths", note: text },
  }) as const satisfies StudentEdit
const type = (...edits: readonly StudentEdit[]) => writeStudentEdits([...edits])

const notes = (shown: Awaited<ReturnType<typeof readPhone>>) =>
  ofKind(shown, "subject").map((fields) => fields.note)
const notesHere = async () => notes(await readPhone())
const notesOf = (student: Student) => notes(readAccountOf(servers, student))
const eventsHere = async () => ofKind(await readPhone(), "personalEvent").length
const copyDate = async () => (await syncStorage.read([])).setAside?.savedAt

const differs = (onDevice: string, inAccount: string) => ({
  kind: "subject",
  record: "maths",
  name: "Maths",
  field: "note",
  onDevice,
  inAccount,
})

/**
 * A phone of Léa: "older" is set aside since her first account, which was deleted, and it
 * shows "LEA". Her new account, from another phone, has "NEW".
 */
async function phoneWithOlderCopy(): Promise<Phone> {
  await createFilledPhone(database, lea, () => type(note("FIRST")))
  const phone = createPhone(database)
  await phone.use(async (app) => {
    type(note("older"))
    // Without an older copy there is no question, and this joining makes one.
    expect(await openSheet(app, lea)).toBeNull()
    app.joining.leave()
    await settle()
    expect(await notesHere()).toEqual(["FIRST"])
    servers.deleteAccount(lea)
    await sync(app)
    signUpAgain()
    type(note("LEA"))
  })
  await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
  await createFilledPhone(database, lea, () => type(note("NEW")))
  return phone
}

/** What the student finds after a sign-out with [Put back]. */
async function putBack(phone: Phone) {
  return phone.use(async ({ account }) => {
    const signOut = createSignOut(account.client)
    signOut.choose("putBack")
    await settle()
    expect(signOut.getState()).toEqual({ step: "done" })
    return notesHere()
  })
}

it("shows a note when nothing else is missing, and [Continue] gives it up", async () => {
  const phone = await phoneWithOlderCopy()
  await phone.use(async (app) => {
    const older = await copyDate()
    const sheet = (await openSheet(app, lea))!
    expect(sheet).toMatchObject({
      account: "full",
      isFromOtherAccount: false,
      replaces: { savedAt: older },
      notKept: [differs("LEA", "NEW")],
    })
    expect(hasOnlyOtherValues(sheet)).toBe(true)
    // Nothing moved before the answer.
    expect(await notesHere()).toEqual(["LEA"])

    const { differences } = await answerSheet(app, "add")
    expect(differences).toEqual([differs("LEA", "NEW")])
    expect(await sync(app)).toBe("upToDate")
    expect(await notesHere()).toEqual(["NEW"])
    expect(notesOf(lea)).toEqual(["NEW"])
    expect(await copyDate()).toBe(older)
  })
  expect(await putBack(phone)).toEqual(["older"])
})

it("keeps the note with [Set aside], in place of the older copy", async () => {
  const phone = await phoneWithOlderCopy()
  await phone.use(async (app) => {
    const older = await copyDate()
    await openSheet(app, lea)
    await answerSheet(app, "doNotAdd")
    expect(await sync(app)).toBe("upToDate")
    expect(await notesHere()).toEqual(["NEW"])
    expect(notesOf(lea)).toEqual(["NEW"])
    expect(await copyDate()).not.toBe(older)
  })
  expect(await putBack(phone)).toEqual(["LEA"])
})

it("changes nothing with [Cancel]", async () => {
  const phone = await phoneWithOlderCopy()
  await phone.use(async (app) => {
    const before = await readPhone()
    const older = await copyDate()
    expect(await openSheet(app, lea)).not.toBeNull()
    expect(app.joining.cancel()).toBe(true)
    await settle()
    expect(await readPhone()).toEqual(before)
    expect(await copyDate()).toBe(older)
    expect(notesOf(lea)).toEqual(["NEW"])
    expect(app.session.getState().status).toBe("signedOut")
  })
})

it("asks to add what is missing too, and still says what [Add] erases", async () => {
  const phone = await phoneWithOlderCopy()
  await phone.use(async (app) => {
    type(event("dentist", "Dentiste"))
    const sheet = (await openSheet(app, lea))!
    expect(sheet).toMatchObject({
      added: { personalEvents: 1 },
      notKept: [differs("LEA", "NEW")],
    })
    expect(hasOnlyOtherValues(sheet)).toBe(false)
    await answerSheet(app, "add")
    expect(await sync(app)).toBe("upToDate")
    expect(await notesHere()).toEqual(["NEW"])
    expect(await eventsHere()).toBe(1)
    expect(ofKind(readAccountOf(servers, lea), "personalEvent")).toHaveLength(1)
  })
})

it.each(["add", "doNotAdd"] as const)(
  "asks again, with the new value, when the note changes under the sheet: %s",
  async (choice) => {
    const phone = await phoneWithOlderCopy()
    await phone.use(async (app) => {
      await openSheet(app, lea)
      type(note("LEA 2"))
      app.joining.answer(choice)
      await settle()
      expect(readQuestion(app)?.notKept).toEqual([differs("LEA 2", "NEW")])
      expect(await notesHere()).toEqual(["LEA 2"])
      await answerSheet(app, choice)
      expect(await notesHere()).toEqual(["NEW"])
    })
    expect(await putBack(phone)).toEqual([choice === "add" ? "older" : "LEA 2"])
  },
)

it("still has everything when the app is killed before the answer, and asks again", async () => {
  const phone = await phoneWithOlderCopy()
  const [before, older] = await phone.use(async (app) => {
    const seen = [await readPhone(), await copyDate()] as const
    expect(await openSheet(app, lea)).not.toBeNull()
    return seen
  })
  // Closed on the question, without an answer.
  await phone.use(async (app) => {
    expect(await readPhone()).toEqual(before)
    expect(await copyDate()).toBe(older)
    expect(notesOf(lea)).toEqual(["NEW"])
    expect(readQuestion(app)?.notKept).toEqual([differs("LEA", "NEW")])
  })
})

it("says the same of the data of another account", async () => {
  await createFilledPhone(database, tom, () => type(note("TOM")))
  const phone = await phoneWithOlderCopy()
  await phone.use(async (app) => {
    expect(await openSheet(app, lea)).not.toBeNull()
    await answerSheet(app, "add")
    const signOut = createSignOut(app.account.client)
    signOut.choose("keep")
    await settle()
    expect(await openSheet(app, tom)).toMatchObject({
      isFromOtherAccount: true,
      notKept: [differs("NEW", "TOM")],
    })
  })
})

// The account may have deleted an item, with another text. Its text is then in the list
// too, and [Add] offers it back.
it("lists the text of an item that the account has deleted", async () => {
  const dentist = (description: string) =>
    event("dentist", "Dentiste", { description })
  await createFilledPhone(database, lea, () => type(dentist("FIRST")))
  const phone = createPhone(database)
  await phone.use(async (app) => {
    type(dentist("older"))
    await openSheet(app, lea)
    app.joining.leave()
    await settle()
    servers.deleteAccount(lea)
    await sync(app)
    signUpAgain()
    type(dentist("LEA"))
  })
  const other = await createFilledPhone(database, lea, () =>
    type(dentist("SECOND")),
  )
  // Deleted without a network, so without having seen "NEW".
  onlineManager.setOnline(false)
  await other.use(async () => {
    type({ do: "delete", kind: "personalEvent", record: "dentist" })
    await settle()
  })
  onlineManager.setOnline(true)
  await createPhone(database).use(async (app) => {
    await openSheet(app, lea)
    type({
      do: "change",
      kind: "personalEvent",
      record: "dentist",
      fields: { description: "NEW" },
    })
    await sync(app)
  })
  await other.use(sync)
  await phone.use(async (app) => {
    expect(await openSheet(app, lea)).toMatchObject({
      account: "empty",
      notKept: [
        {
          kind: "personalEvent",
          field: "description",
          onDevice: "LEA",
          inAccount: "NEW",
        },
      ],
    })
    await answerSheet(app, "add")
    expect(await sync(app)).toBe("upToDate")
    expect(await eventsHere()).toBe(0)
    expect(await app.account.client.listOffers()).toMatchObject([
      { record: "dentist", fields: { description: "NEW" } },
    ])
  })
})
